# Chunari The Ethnic Store — Windows Desktop POS (v11 Final)

Offline-first Windows desktop billing & ledger application built with Electron, React, Vite, and Tailwind CSS.

## What Was Fixed in v11 (`v1.9.0`)
- **Full-Width Dividers (No More Short Lines):** Replaced clipped `<p>` monospace rules with true `100%` width CSS borders (`receipt-rule-double` and `receipt-rule-single`) so every horizontal divider runs flush across the full 48mm print width.
- **Crisp, Sharp Text (No More Blurry/Fading Strokes):** Removed `text-rendering: optimizeSpeed`, `-webkit-font-smoothing: none`, and `tracking-tighter`, and tuned font weight to `500` so the Windows `POS-58-Series` spooler renders clean, dark characters without double-bold dithering.
- **Guaranteed Bottom Feed Clearance for Google Review QR:** Added visible blank feed lines ending with a subtle `.` anchor below the Google Review QR so the Windows print spooler is forced to feed the paper cleanly past the tear bar instead of trimming trailing empty padding.
- **Exact APK Header & Totals Alignment:** Clean non-splitting phone lines, full `DISCOUNT (X%)` label, and tighter colon alignment on `SUBTOTAL`, `DISCOUNT`, and `NET PAYABLE`.
- **Data Safety:** Upgrading over an earlier build preserves all existing bills, customer contacts, and ledgers inside `C:\ChunariEthnicStore\`.
