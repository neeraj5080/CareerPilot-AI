import mammoth from 'mammoth';
import { PDFParse } from 'pdf-parse';
import { stripHtmlToText, validateSafeExternalUrl } from './security.ts';

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

export async function extractTextFromFileUpload(params: {
  fileName: string;
  mimeType: string;
  base64Data: string;
}): Promise<string> {
  const { fileName, mimeType, base64Data } = params;
  if (!base64Data || typeof base64Data !== 'string') {
    throw new Error('No file data provided.');
  }

  const buffer = Buffer.from(base64Data, 'base64');
  if (buffer.byteLength === 0) {
    throw new Error('Uploaded file is empty.');
  }
  if (buffer.byteLength > MAX_UPLOAD_BYTES) {
    throw new Error('File exceeds the 5 MB size limit.');
  }

  const lowerName = (fileName || '').toLowerCase();

  // Plain text / Markdown
  if (
    mimeType === 'text/plain' ||
    mimeType === 'text/markdown' ||
    lowerName.endsWith('.txt') ||
    lowerName.endsWith('.md')
  ) {
    return buffer.toString('utf8').replace(/\u0000/g, '').trim();
  }

  // DOCX via mammoth
  if (
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    lowerName.endsWith('.docx')
  ) {
    const result = await mammoth.extractRawText({ buffer });
    const text = (result.value || '').trim();
    if (!text) {
      throw new Error('No readable text could be extracted from the DOCX file.');
    }
    return text;
  }

  // PDF text extraction runs locally; image-only PDFs require OCR.
  if (mimeType === 'application/pdf' || lowerName.endsWith('.pdf')) {
    const parser = new PDFParse({ data: buffer });
    try {
      const result = await parser.getText();
      const extracted = result.text.trim();
      if (!extracted) {
        throw new Error('No readable text could be extracted from the PDF. Image-only PDFs require OCR.');
      }
      return extracted;
    } finally {
      await parser.destroy();
    }
  }

  throw new Error('Unsupported file format. Please upload a PDF, DOCX, TXT, or MD file.');
}

export async function fetchJobPostingFromUrl(rawUrl: string): Promise<{ url: string; text: string }> {
  const parsed = await validateSafeExternalUrl(rawUrl);

  const response = await fetch(parsed.toString(), {
    method: 'GET',
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; NextRoleAI/1.0)',
      Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8',
    },
    redirect: 'follow',
    signal: AbortSignal.timeout(10000),
  });

  if (!response.ok) {
    throw new Error(
      `The target page returned HTTP ${response.status}. Many job boards block automated fetches — please paste the job description text or upload the document instead.`
    );
  }

  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('text/') && !contentType.includes('html') && !contentType.includes('xhtml')) {
    throw new Error('URL did not return readable HTML or text content.');
  }

  const rawBody = await response.text();
  const text = contentType.includes('html') ? stripHtmlToText(rawBody) : rawBody.trim();

  if (text.length < 80) {
    throw new Error(
      'Very little readable text was found on that page (it may require JavaScript rendering or login). Please paste the job description text directly.'
    );
  }

  return {
    url: response.url || parsed.toString(),
    text: text.slice(0, 35000),
  };
}
