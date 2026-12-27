/**
 * Transforme un document HTML affiché dans une page en image PNG, sans bibliothèque : la page est
 * redessinée dans un SVG puis sur un canevas. Source en texte, car elle s'exécute dans la page du document.
 */
export const SOURCE_CAPTURE = `
function capturerDocument(doc, largeur, fini) {
  try {
    var racine = doc.documentElement;
    racine.style.width = largeur + 'px';
    racine.style.background = '#ffffff';
    var hauteur = Math.ceil(racine.getBoundingClientRect().height);
    var copie = racine.cloneNode(true);
    copie.querySelectorAll('script').forEach(function (s) { s.remove(); });
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + largeur + '" height="' + hauteur + '"><foreignObject width="100%" height="100%">'
      + new XMLSerializer().serializeToString(copie) + '</foreignObject></svg>';
    var image = new Image();
    image.onload = function () {
      try {
        var toile = document.createElement('canvas');
        toile.width = largeur * 2;
        toile.height = hauteur * 2;
        var c = toile.getContext('2d');
        c.fillStyle = '#ffffff';
        c.fillRect(0, 0, toile.width, toile.height);
        c.drawImage(image, 0, 0, toile.width, toile.height);
        fini(toile.toDataURL('image/png'));
      } catch (e) { fini(null); }
    };
    image.onerror = function () { fini(null); };
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  } catch (e) { fini(null); }
}`;

export const estImageCapturee = (v: unknown): v is string => typeof v === 'string' && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(v);
