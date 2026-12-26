// Only the visual presentation changes. The thermal formatter remains the source
// of every printed field (including totals, payment and delivery identity).
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]!);
const divider = (line: string) => /^-{10,}$/.test(line);

export const modernReceiptStyles = (paperWidth: 58 | 80) => `
.receipt-modern{font-family:Arial,'Helvetica Neue',sans-serif;font-size:${paperWidth === 58 ? '9pt' : '10pt'};line-height:1.23;overflow-wrap:anywhere;padding-top:1mm;padding-bottom:2mm}
.receipt-modern *{box-sizing:border-box}
.receipt-modern p{margin:0}
.receipt-modern header{text-align:center;border-bottom:1px solid #000;padding-bottom:2mm;margin-bottom:1.5mm;break-inside:avoid}
.receipt-brand{font-size:13pt;font-weight:800;letter-spacing:.4px;line-height:1.05}
.receipt-subbrand{font-size:8pt;font-weight:700;letter-spacing:1px;margin-top:1mm!important}
.receipt-number{font-size:${paperWidth === 58 ? '20pt' : '23pt'};font-weight:900;line-height:1.05;margin:2mm 0 1mm!important}
.receipt-number-label{display:block;font-size:9pt;font-weight:800;letter-spacing:.8px;margin-bottom:.5mm}
.receipt-number-value{display:block}
.receipt-shift{font-size:9pt;font-weight:700;letter-spacing:.4px}
.receipt-order{font-size:10pt;font-weight:700;margin-top:1mm!important}
.receipt-rule{border:0;border-top:1px dashed #000;margin:1.5mm 0}
.receipt-line{padding:.25mm 0}
.receipt-meta{font-size:8.5pt}
.receipt-item{font-size:10.5pt;font-weight:700;padding:1mm 0 .5mm}
.receipt-pair{display:flex;justify-content:space-between;align-items:baseline;gap:1.5mm;padding:.35mm 0}
.receipt-pair span:last-child{font-weight:700;text-align:right;flex-shrink:0}
.receipt-total{font-size:13pt;font-weight:900;border-top:1px solid #000;padding:1.5mm 0;margin-top:1mm}
.receipt-paid{font-size:11pt;text-align:center;font-weight:900;border:1px solid #000;border-radius:1mm;margin:1.5mm 0;padding:1mm;break-inside:avoid}
.receipt-address{border:1px solid #000;border-radius:1mm;padding:1.5mm;margin:1.5mm 0;break-inside:avoid}
.receipt-address-heading{font-size:8pt;font-weight:800;letter-spacing:.6px;margin-bottom:.75mm!important}
.receipt-address .receipt-line{font-weight:600}
.receipt-address .receipt-district{font-size:8pt;font-weight:400}
.receipt-alert{border-left:2px solid #000;padding:1mm 1.5mm;margin:1mm 0;font-size:10pt;font-weight:900;break-inside:avoid}
.receipt-note{font-weight:700;padding:.6mm 0 .6mm 1.5mm;border-left:1px solid #000}
.receipt-footer{text-align:center;font-size:8pt;font-weight:600;margin-top:2mm!important}
.receipt-qr{border-top:1px dashed #000;text-align:center;break-inside:avoid;margin:1.5mm 0 0;padding-top:1.5mm}
.receipt-qr svg{display:block;margin:0 auto;max-width:100%;height:auto}
.receipt-qr p{font-size:9pt;font-weight:800;margin:0}
`;

// Recognize only receipts emitted by formatReceipt/formatDeliveryTicket. The
// printer alignment test and route manifest keep their original monospace layout.
export function modernReceiptMarkup(text: string): string | null {
  const lines = text.split(/\r?\n/).map(line => line.trim());
  const brand = lines.indexOf('ULTRACONNECT');
  const identity = lines.findIndex((line, index) => index > brand && /^(PEDIDO|DELIVERY) #/.test(line));
  if (brand < 0 || brand > 4 || lines[brand + 1] !== 'SABOR E BRASA' || identity < 0 || identity > 8) return null;
  const command = lines.slice(0, brand).find(line => /^COMANDA N[?º°] /i.test(line));
  const shift = lines.slice(0, brand).find(line => line.startsWith('TURNO:'));
  const order = lines[identity]!;
  let html = '<main class="receipt-modern"><header><p class="receipt-brand">ULTRACONNECT</p><p class="receipt-subbrand">SABOR E BRASA</p>';
  const heading = command?.replace(/^COMANDA N[?º°] /i, 'COMANDA Nº ') ?? order;
  const numberParts = /^(COMANDA Nº |PEDIDO #|DELIVERY #)(.+)$/.exec(heading);
  html += numberParts
    ? `<p class="receipt-number"><span class="receipt-number-label">${escapeHtml(numberParts[1]!)}</span><span class="receipt-number-value">${escapeHtml(numberParts[2]!)}</span></p>`
    : `<p class="receipt-number">${escapeHtml(heading)}</p>`;
  if (shift) html += `<p class="receipt-shift">${escapeHtml(shift)}</p>`;
  if (command) html += `<p class="receipt-order">${escapeHtml(order)}</p>`;
  html += '</header>';
  let inAddress = false;
  let previousRule = true;
  for (const line of lines.slice(identity + 1)) {
    if (!line) continue; // compact the thermal layout without removing any data
    if (divider(line)) {
      if (inAddress) { html += '</section>'; inAddress = false; }
      if (previousRule) continue;
      html += '<hr class="receipt-rule">';
      previousRule = true;
      continue;
    }
    previousRule = false;
    if (line === 'ENTREGAR EM:') {
      if (inAddress) html += '</section>';
      html += '<section class="receipt-address"><p class="receipt-address-heading">ENTREGAR EM:</p>';
      inAddress = true;
      continue;
    }
    const safe = escapeHtml(line);
    if (inAddress) {
      html += `<p class="receipt-line${line.startsWith('DISTRITO:') ? ' receipt-district' : ''}">${safe}</p>`;
      continue;
    }
    if (/^ATENCAO: TEM /.test(line)) html += `<p class="receipt-alert">${safe.replace(/^ATENCAO:/, 'ATENÇÃO:').replace('OBSERVACAO', 'OBSERVAÇÃO')}</p>`;
    else if (/^OBS:/.test(line)) html += `<p class="receipt-note">${safe}</p>`;
    else if (/^PAGO(?: NO PIX| [·?] )/.test(line)) html += `<p class="receipt-paid">${safe}</p>`;
    else if (line === 'FIM DO PEDIDO') html += '<p class="receipt-footer">FIM DO PEDIDO</p>';
    else {
      const pair = /^(TOTAL|SUBTOTAL|DESCONTO|TAXA|SERVICO|Preco unit\.|Subtotal|A RECEBER|TROCO PARA):\s+(.+)$/.exec(line);
      if (pair) {
        html += `<p class="receipt-pair${pair[1] === 'TOTAL' ? ' receipt-total' : ''}"><span>${escapeHtml(pair[1]!)}:</span><span>${escapeHtml(pair[2]!)}</span></p>`;
      } else {
        const className = /^\d+x\s/.test(line) ? 'receipt-item' : /^(DATA|HORA|TIPO|WHATSAPP):/.test(line) ? 'receipt-line receipt-meta' : 'receipt-line';
        html += `<p class="${className}">${safe}</p>`;
      }
    }
  }
  if (inAddress) html += '</section>';
  return html + '</main>';
}
