/** Document categories and client-side upload pre-checks (the backend re-validates everything). */

export const DOCUMENT_CATEGORIES: { value: string; label: string }[] = [
  { value: "IDENTITY", label: "Identity (passport / ID)" },
  { value: "EDUCATION", label: "Education" },
  { value: "EMPLOYMENT", label: "Employment" },
  { value: "ENGLISH", label: "English language test" },
  { value: "FINANCIAL", label: "Financial" },
  { value: "FAMILY", label: "Family / relationship" },
  { value: "IMMIGRATION", label: "Immigration record" },
  { value: "OTHER", label: "Other" },
];

export const ACCEPTED_UPLOAD_EXTENSIONS = [".pdf", ".png", ".jpg", ".jpeg", ".docx"];
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

export function categoryLabel(value: string): string {
  return DOCUMENT_CATEGORIES.find((c) => c.value === value)?.label ?? value;
}

/** Returns an error message, or null when the file passes the client-side pre-checks. */
export function precheckUpload(file: File | null): string | null {
  if (!file) return "Choose a file to upload.";
  const name = file.name.toLowerCase();
  if (!ACCEPTED_UPLOAD_EXTENSIONS.some((ext) => name.endsWith(ext))) {
    return "Only PDF, PNG, JPG or DOCX files can be uploaded.";
  }
  if (file.size === 0) return "This file is empty.";
  if (file.size > MAX_UPLOAD_BYTES) return "Files must be 25 MB or smaller.";
  return null;
}
