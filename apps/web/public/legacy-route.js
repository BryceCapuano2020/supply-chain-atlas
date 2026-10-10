// Moves an old `?product=<id>` address to the study's own address before the page is painted. It is an
// external file in the head, so the content security policy allows it without `unsafe-inline`.
(function () {
  var params = new URLSearchParams(location.search);
  var id = params.get('product');
  if (id === null || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(id)) {
    return;
  }
  params.delete('product');
  // The script sits at the site's base path, so the study's address is relative to it.
  var base = document.currentScript ? new URL('.', document.currentScript.src).pathname : '/';
  var query = params.toString();
  location.replace(
    base +
      'items/' +
      encodeURIComponent(id) +
      '/' +
      (query === '' ? '' : '?' + query) +
      location.hash,
  );
})();
