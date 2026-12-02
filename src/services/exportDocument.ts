import JSZip from 'jszip';
import { db } from '../db/database';
import type { BookItem, OutlineNode } from '../types/models';

function sanitizeFileName(raw: string): string {
  const cleaned = raw
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return (cleaned || 'documento').slice(0, 90);
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * Downloads the original binary file (.pdf, .docx, or .epub) stored locally in IndexedDB.
 */
export async function downloadStoredBook(book: BookItem): Promise<boolean> {
  const record = await db.bookFiles.get(book.id);
  if (!record) return false;

  const mimeMap: Record<BookItem['format'], string> = {
    pdf: 'application/pdf',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    epub: 'application/epub+zip',
  };
  const mime = record.mimeType || mimeMap[book.format] || 'application/octet-stream';
  const ext = `.${book.format}`;
  const baseName = sanitizeFileName(book.title || book.fileName.replace(/\.[^.]+$/, ''));
  const finalName = baseName.toLowerCase().endsWith(ext) ? baseName : `${baseName}${ext}`;

  const data = record.data instanceof Uint8Array ? new Uint8Array(record.data) : record.data.slice(0);
  triggerBlobDownload(new Blob([data], { type: mime }), finalName);
  return true;
}

export interface ExportDocumentInput {
  title: string;
  subtitle?: string;
  htmlContent?: string;
  plainContent?: string;
  outlineNodes?: OutlineNode[];
}

function renderOutlineToHtml(nodes: OutlineNode[], depth = 0): string {
  if (nodes.length === 0) return '';
  return nodes
    .map((node) => {
      const indent = depth * 18;
      const borderColor = depth === 0 ? '#8B5CF6' : depth === 1 ? '#C084FC' : '#E2D4F7';
      const bg = depth === 0 ? '#F5EEFF' : '#FFFFFF';
      const detailHtml = node.detail?.trim()
        ? `<div style="font-size:12px;color:#5E4B78;margin-top:3px;">${escapeHtml(node.detail)}</div>`
        : '';
      const childrenHtml =
        node.children && node.children.length > 0
          ? renderOutlineToHtml(node.children, depth + 1)
          : '';
      return `
        <div style="margin-left:${indent}px;margin-bottom:8px;padding:8px 12px;border-left:3px solid ${borderColor};background:${bg};border-radius:8px;">
          <div style="font-weight:${depth === 0 ? 700 : 600};font-size:${depth === 0 ? 15 : 13.5}px;color:#2E1F3E;">${escapeHtml(node.text)}</div>
          ${detailHtml}
        </div>
        ${childrenHtml}
      `;
    })
    .join('\n');
}

function buildPrintableHtml(input: ExportDocumentInput): string {
  const safeTitle = escapeHtml(input.title || "Apunte · Coldi's Corner");
  const safeSub = input.subtitle ? escapeHtml(input.subtitle) : '';
  const bodyHtml =
    input.outlineNodes && input.outlineNodes.length > 0
      ? renderOutlineToHtml(input.outlineNodes)
      : input.htmlContent && input.htmlContent.trim()
      ? input.htmlContent
      : (input.plainContent || '')
          .split(/\n+/)
          .map((line) => `<p>${escapeHtml(line)}</p>`)
          .join('');

  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>${safeTitle}</title>
  <style>
    @page { size: letter; margin: 16mm 18mm; }
    * { box-sizing: border-box; }
    body {
      font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
      color: #2E1F3E;
      background: #FFFFFF;
      margin: 0;
      padding: 0;
      line-height: 1.65;
      font-size: 13.5px;
    }
    .doc-header {
      border-bottom: 2px solid #E5D5FA;
      padding-bottom: 10px;
      margin-bottom: 18px;
    }
    .doc-title {
      font-size: 22px;
      font-weight: 700;
      margin: 0 0 4px;
      color: #2E1F3E;
    }
    .doc-sub {
      font-size: 12px;
      color: #7A6693;
      margin: 0;
    }
    h1 { font-size: 19px; margin: 16px 0 6px; color: #3F2466; }
    h2 { font-size: 16px; margin: 14px 0 6px; color: #533086; }
    h3 { font-size: 14.5px; margin: 12px 0 4px; color: #533086; }
    p { margin: 0 0 8px; }
    ul, ol { margin: 6px 0 10px; padding-left: 22px; }
    li { margin-bottom: 4px; }
    blockquote {
      margin: 10px 0;
      padding: 8px 14px;
      border-left: 4px solid #8B5CF6;
      background: #F7F2FD;
      border-radius: 0 8px 8px 0;
    }
    mark { padding: 1px 3px; border-radius: 3px; }
    table { width: 100%; border-collapse: collapse; margin: 10px 0; }
    th, td { border: 1px solid #DCCBF4; padding: 6px 8px; text-align: left; }
    th { background: #F5EEFF; }
    img { max-width: 100%; height: auto; }
  </style>
</head>
<body>
  <div class="doc-header">
    <h1 class="doc-title">${safeTitle}</h1>
    ${safeSub ? `<p class="doc-sub">${safeSub}</p>` : ''}
  </div>
  <div class="doc-body">
    ${bodyHtml || '<p>(Documento vacío)</p>'}
  </div>
</body>
</html>`;
}

// === Real OpenXML Word (.docx) Generator using JSZip ===

interface RunStyle {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  highlight?: boolean;
}

function buildDocxRun(text: string, style: RunStyle): string {
  if (!text) return '';
  const rPrParts: string[] = [];
  if (style.bold) rPrParts.push('<w:b/>');
  if (style.italic) rPrParts.push('<w:i/>');
  if (style.underline) rPrParts.push('<w:u w:val="single"/>');
  if (style.highlight) rPrParts.push('<w:highlight w:val="yellow"/>');
  const rPr = rPrParts.length > 0 ? `<w:rPr>${rPrParts.join('')}</w:rPr>` : '';
  return `<w:r>${rPr}<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r>`;
}

function collectInlineRuns(node: Node, style: RunStyle, out: string[]): void {
  if (node.nodeType === Node.TEXT_NODE) {
    const val = node.textContent ?? '';
    if (val) out.push(buildDocxRun(val, style));
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return;

  const el = node as HTMLElement;
  const tag = el.tagName.toUpperCase();
  if (tag === 'BR') {
    out.push('<w:r><w:br/></w:r>');
    return;
  }

  const nextStyle: RunStyle = { ...style };
  if (tag === 'STRONG' || tag === 'B') nextStyle.bold = true;
  if (tag === 'EM' || tag === 'I') nextStyle.italic = true;
  if (tag === 'U') nextStyle.underline = true;
  if (tag === 'MARK' || (el.getAttribute('style') ?? '').toLowerCase().includes('background')) {
    nextStyle.highlight = true;
  }

  for (const child of Array.from(el.childNodes)) {
    collectInlineRuns(child, nextStyle, out);
  }
}

function makeParagraphXml(runsXml: string, options?: { styleId?: string; indentLeftTwips?: number; quote?: boolean }): string {
  const pPrParts: string[] = [];
  if (options?.styleId) pPrParts.push(`<w:pStyle w:val="${options.styleId}"/>`);
  if (options?.indentLeftTwips) pPrParts.push(`<w:ind w:left="${options.indentLeftTwips}"/>`);
  if (options?.quote) {
    pPrParts.push(
      '<w:pBdr><w:left w:val="single" w:sz="18" w:space="8" w:color="8B5CF6"/></w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="F7F2FD"/>'
    );
  }
  const pPr = pPrParts.length > 0 ? `<w:pPr>${pPrParts.join('')}</w:pPr>` : '';
  return `<w:p>${pPr}${runsXml}</w:p>`;
}

function htmlToDocxParagraphs(html: string): string[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const paragraphs: string[] = [];

  const pushBlock = (el: HTMLElement, opts?: { styleId?: string; indentLeftTwips?: number; quote?: boolean; prefix?: string }) => {
    const runs: string[] = [];
    if (opts?.prefix) runs.push(buildDocxRun(opts.prefix, { bold: true }));
    collectInlineRuns(el, {}, runs);
    if (runs.length > 0) {
      paragraphs.push(makeParagraphXml(runs.join(''), opts));
    }
  };

  const walk = (parent: Element) => {
    for (const child of Array.from(parent.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) {
        const txt = (child.textContent ?? '').trim();
        if (txt) {
          paragraphs.push(makeParagraphXml(buildDocxRun(txt, {})));
        }
        continue;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      const el = child as HTMLElement;
      const tag = el.tagName.toUpperCase();

      if (tag === 'H1') {
        pushBlock(el, { styleId: 'Heading1' });
      } else if (tag === 'H2') {
        pushBlock(el, { styleId: 'Heading2' });
      } else if (tag === 'H3' || tag === 'H4') {
        pushBlock(el, { styleId: 'Heading3' });
      } else if (tag === 'BLOCKQUOTE') {
        pushBlock(el, { indentLeftTwips: 360, quote: true });
      } else if (tag === 'UL') {
        for (const li of Array.from(el.children)) {
          if (li.tagName.toUpperCase() === 'LI') {
            pushBlock(li as HTMLElement, { indentLeftTwips: 360, prefix: '• ' });
          }
        }
      } else if (tag === 'OL') {
        let num = 1;
        for (const li of Array.from(el.children)) {
          if (li.tagName.toUpperCase() === 'LI') {
            pushBlock(li as HTMLElement, { indentLeftTwips: 360, prefix: `${num}. ` });
            num += 1;
          }
        }
      } else if (tag === 'DIV' && el.querySelector('p, div, h1, h2, h3, ul, ol, blockquote')) {
        walk(el);
      } else {
        pushBlock(el);
      }
    }
  };

  walk(doc.body);
  return paragraphs;
}

function outlineToDocxParagraphs(nodes: OutlineNode[], depth = 0): string[] {
  const out: string[] = [];
  for (const node of nodes) {
    const prefix = depth === 0 ? '▪ ' : depth === 1 ? '• ' : '– ';
    const runs = [buildDocxRun(prefix + node.text, { bold: depth <= 1 })];
    out.push(makeParagraphXml(runs.join(''), { indentLeftTwips: depth * 360 }));
    if (node.detail?.trim()) {
      out.push(
        makeParagraphXml(buildDocxRun(node.detail.trim(), { italic: true }), {
          indentLeftTwips: depth * 360 + 220,
        })
      );
    }
    if (node.children && node.children.length > 0) {
      out.push(...outlineToDocxParagraphs(node.children, depth + 1));
    }
  }
  return out;
}

/**
 * Generates and downloads a real Microsoft Word (.docx) document 100% offline.
 */
export async function exportToDocx(input: ExportDocumentInput): Promise<void> {
  const titleText = input.title.trim() || "Apunte · Coldi's Corner";
  const bodyParagraphs: string[] = [
    makeParagraphXml(buildDocxRun(titleText, { bold: true }), { styleId: 'Title' }),
  ];

  if (input.subtitle?.trim()) {
    bodyParagraphs.push(
      makeParagraphXml(buildDocxRun(input.subtitle.trim(), { italic: true }))
    );
  }

  if (input.outlineNodes && input.outlineNodes.length > 0) {
    bodyParagraphs.push(...outlineToDocxParagraphs(input.outlineNodes));
  } else if (input.htmlContent && input.htmlContent.trim()) {
    bodyParagraphs.push(...htmlToDocxParagraphs(input.htmlContent));
  } else if (input.plainContent?.trim()) {
    for (const line of input.plainContent.split(/\n+/)) {
      if (line.trim()) {
        bodyParagraphs.push(makeParagraphXml(buildDocxRun(line.trim(), {})));
      }
    }
  }

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${bodyParagraphs.join('\n    ')}
    <w:sectPr>
      <w:pgSz w:w="12240" w:h="15840"/>
      <w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/>
        <w:color w:val="2E1F3E"/>
        <w:sz w:val="22"/>
      </w:rPr>
    </w:rPrDefault>
    <w:pPrDefault>
      <w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr>
    </w:pPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:styleId="Title">
    <w:name w:val="Title"/>
    <w:pPr><w:spacing w:after="160"/></w:pPr>
    <w:rPr><w:b/><w:color w:val="4C1D95"/><w:sz w:val="36"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading1">
    <w:name w:val="heading 1"/>
    <w:pPr><w:spacing w:before="200" w:after="100"/></w:pPr>
    <w:rPr><w:b/><w:color w:val="5B21B6"/><w:sz w:val="30"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading2">
    <w:name w:val="heading 2"/>
    <w:pPr><w:spacing w:before="160" w:after="80"/></w:pPr>
    <w:rPr><w:b/><w:color w:val="6D28D9"/><w:sz w:val="26"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading3">
    <w:name w:val="heading 3"/>
    <w:pPr><w:spacing w:before="120" w:after="60"/></w:pPr>
    <w:rPr><w:b/><w:color w:val="6D28D9"/><w:sz w:val="24"/></w:rPr>
  </w:style>
</w:styles>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const docRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const zip = new JSZip();
  zip.file('[Content_Types].xml', contentTypesXml);
  zip.file('_rels/.rels', relsXml);
  zip.file('word/document.xml', documentXml);
  zip.file('word/styles.xml', stylesXml);
  zip.file('word/_rels/document.xml.rels', docRelsXml);

  const blob = await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
  triggerBlobDownload(blob, `${sanitizeFileName(titleText)}.docx`);
}

/**
 * Exports any Apunte, Resumen, Esquema, or Word/EPUB book to PDF.
 * - On Windows 11 Electron: saves a real .pdf directly via Electron printToPDF + Save dialog.
 * - On Mobile / Web PWA: opens a clean print-ready frame for instant "Guardar como PDF".
 */
export async function exportToPdf(input: ExportDocumentInput): Promise<void> {
  const fileName = `${sanitizeFileName(input.title || "Coldis-Corner")}.pdf`;
  const html = buildPrintableHtml(input);

  if (window.coldiDesktop?.exportHtmlToPdf) {
    const res = await window.coldiDesktop.exportHtmlToPdf(html, fileName);
    if (res.ok || res.cancelled) return;
  }

  // Fallback for Mobile / Web browsers: clean hidden iframe print-to-PDF
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const frameDoc = iframe.contentWindow?.document;
  if (!frameDoc || !iframe.contentWindow) {
    iframe.remove();
    return;
  }

  frameDoc.open();
  frameDoc.write(html);
  frameDoc.close();

  const cleanup = () => {
    window.setTimeout(() => iframe.remove(), 1200);
  };

  window.setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      cleanup();
    }
  }, 250);
}
