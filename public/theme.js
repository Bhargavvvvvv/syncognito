/* global localStorage, document */
// Restore the colour scheme before painting the page, including on slow connections.
try {
  if (localStorage.getItem('syncognito-theme') === 'light') {
    document.documentElement.dataset.theme = 'light'
    document.querySelector('meta[name=theme-color]').content = '#f7f6ed'
  }
} catch {
  // The theme switch still works without persistent storage.
}
