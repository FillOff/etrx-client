export function dlReportUrl(id: string | number) {
  return `https://dl.gsu.by/report.asp?id=${encodeURIComponent(String(id))}`;
}
