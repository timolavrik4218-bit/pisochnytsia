// Віддає гравцеві файл. Повертає true, якщо він одразу пішов у завантаження.
// У застосунку для Android завантажень немає: він сам питає, куди зберегти (об'єкт pisApp).
export function saveFile(blob, name) {
  const app = window.pisApp;
  if (app) {
    const r = new FileReader();
    r.onload = () => app.save(name, blob.type, r.result.slice(r.result.indexOf(',') + 1));
    r.readAsDataURL(blob);
    return false;
  }
  const a = document.createElement('a'),
    url = URL.createObjectURL(blob);
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return true;
}
