const { app, BrowserWindow, ipcMain, shell } = require('electron');
const { execFile } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');

const DATA_DIR = 'C:\\ChunariEthnicStore';
const DB_FILE = path.join(DATA_DIR, 'database.json');
const CONTACTS_CSV = path.join(DATA_DIR, 'Chunari_Customer_Contacts.csv');
const SALES_CSV = path.join(DATA_DIR, 'Chunari_Sales_and_Ledgers.csv');

function ensureDataDir() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
  } catch (err) {
    console.error('Could not create C:\\ChunariEthnicStore:', err);
  }
}

let mainWindow = null;

function createWindow() {
  ensureDataDir();
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 780,
    minWidth: 900,
    minHeight: 620,
    title: 'Chunari The Ethnic Store — Desktop POS',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
}

ipcMain.handle('chunari:load-db', () => {
  ensureDataDir();
  try {
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      return JSON.parse(raw);
    }
  } catch (err) {
    console.error('Error reading DB:', err);
  }
  return null;
});

ipcMain.handle('chunari:save-db', (_, payload) => {
  ensureDataDir();
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(payload, null, 2), 'utf-8');

    if (Array.isArray(payload.billCustomers)) {
      const cLines = ['Customer Name,Phone Number,Date Added'];
      payload.billCustomers.forEach((c) => {
        const d = new Date(c.added_at).toLocaleDateString('en-IN');
        cLines.push(`"${String(c.name || '').replace(/"/g, '""')}",${c.phone},"${d}"`);
      });
      fs.writeFileSync(CONTACTS_CSV, cLines.join('\n'), 'utf-8');
    }

    if (Array.isArray(payload.sales)) {
      const sLines = [
        '=== SALES, CREDIT RECEIPTS & RETURNS REGISTER ===',
        'Date & Time,Entry Type,Payment Mode,Amount (INR),Details'
      ];
      payload.sales.forEach((s) => {
        const dt = new Date(s.created_at).toLocaleString('en-IN');
        const amt = s.type === 'RETURN' ? -s.amount : s.amount;
        sLines.push(`"${dt}",${s.type || 'SALE'},${s.payment_mode},${amt},"${String(s.note || '').replace(/"/g, '""')}"`);
      });
      sLines.push('');
      sLines.push('=== CUSTOMER CREDIT (UDHAAR) LEDGERS ===');
      sLines.push('Customer Name,Mobile Number,Pending Balance (INR),Last Updated');
      (payload.creditors || []).forEach((c) => {
        const dt = new Date(c.updated_at).toLocaleDateString('en-IN');
        sLines.push(`"${String(c.name || '').replace(/"/g, '""')}",${c.phone},${c.total_due},"${dt}"`);
      });
      fs.writeFileSync(SALES_CSV, sLines.join('\n'), 'utf-8');
    }

    return { ok: true, dir: DATA_DIR };
  } catch (err) {
    console.error('Error saving DB:', err);
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('chunari:export-file', (_, { filename, content }) => {
  ensureDataDir();
  try {
    const filePath = path.join(DATA_DIR, filename);
    fs.writeFileSync(filePath, content, 'utf-8');
    return { ok: true, filePath };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('chunari:open-data-folder', () => {
  ensureDataDir();
  shell.openPath(DATA_DIR);
  return { ok: true };
});

ipcMain.handle('chunari:get-printers', async (event) => {
  try {
    const printers = await event.sender.getPrintersAsync();
    return { ok: true, printers };
  } catch (err) {
    return { ok: false, printers: [], error: err.message };
  }
});

// IPC: Direct Raw ESC/POS Printing to COM4 via Windows binary copy (matches CMD behavior)
ipcMain.handle('chunari:print-bluetooth', async (event, rawEscPosData, comPort = 'COM4') => {
  const win = BrowserWindow.fromWebContents(event.sender);
  const printers = win ? await event.sender.getPrintersAsync() : [];
  const spoolerName =
    printers.find((p) => /pos-?58/i.test(p.name))?.name ||
    printers.find((p) => p.isDefault)?.name;

  const trySpoolerFallback = (comError) =>
    new Promise((resolve) => {
      if (!win) {
        resolve({ ok: false, error: comError || 'Window not available for printing' });
        return;
      }
      win.webContents.print(
        {
          silent: true,
          printBackground: true,
          margins: { marginType: 'none' },
          ...(spoolerName ? { deviceName: spoolerName } : {})
        },
        (success, failureReason) => {
          if (success) {
            resolve({ ok: true, via: 'spooler', printer: spoolerName || 'default' });
          } else {
            resolve({
              ok: false,
              error: `${comError}; spooler failed: ${failureReason || 'unknown error'}`
            });
          }
        }
      );
    });

  return new Promise((resolve) => {
    const portPath = `\\\\.\\${comPort}`;
    const tmpFile = path.join(os.tmpdir(), `chunari_receipt_${Date.now()}.bin`);

    try {
      const feedTrailer = Buffer.from('\n\n\n\n\n\x1Bd\x05', 'binary');
      const buf = Buffer.concat([Buffer.from(String(rawEscPosData || ''), 'binary'), feedTrailer]);
      fs.writeFileSync(tmpFile, buf);

      execFile('cmd.exe', ['/c', 'copy', '/b', tmpFile, portPath], (err) => {
        try {
          fs.unlinkSync(tmpFile);
        } catch {}
        if (!err) {
          resolve({ ok: true, via: 'com', port: comPort });
          return;
        }
        console.error(`Raw COM port copy error on ${portPath}:`, err);
        trySpoolerFallback(`Could not print to ${comPort}: ${err.message}`).then(resolve);
      });
    } catch (err) {
      try {
        fs.unlinkSync(tmpFile);
      } catch {}
      trySpoolerFallback(`Could not prepare print job for ${comPort}: ${err.message}`).then(resolve);
    }
  });
});

ipcMain.handle('chunari:open-external', (_, url) => {
  shell.openExternal(url);
});

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
