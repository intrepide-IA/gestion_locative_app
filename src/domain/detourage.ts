/**
 * Suppression du fond d'un cachet photographié ou scanné.
 * Le code est une chaîne : il s'exécute dans un canvas (WebView sur Android, navigateur sur le web),
 * et Hermes ne sait pas redonner la source d'une fonction.
 *
 * Principe : le papier est estimé zone par zone (une ombre sur la photo ne reste donc pas), l'encre est ce
 * qui est plus sombre que le papier, et sa couleur est séparée de celle du papier.
 * shortcut: fond clair attendu ; un cachet clair sur fond sombre est refusé, à revoir si le cas se présente.
 *
 * detourer(pixels RGBA, largeur, hauteur) modifie les pixels et rend le cadre utile, ou null si rien n'est trouvé.
 */
export const SOURCE_DETOURAGE = `
function detourer(px, L, H) {
  var n = L * H, i, x, y, c, transparents = 0;
  for (i = 0; i < n; i++) if (px[i * 4 + 3] < 128) transparents++;
  if (transparents < n * 0.05) {
    var T = Math.max(8, Math.round(Math.max(L, H) / 16));
    var cols = Math.ceil(L / T), rangs = Math.ceil(H / T), fond = [], tx, ty;
    for (ty = 0; ty < rangs; ty++) for (tx = 0; tx < cols; tx++) {
      var pts = [];
      for (y = ty * T; y < Math.min(H, (ty + 1) * T); y += 2) for (x = tx * T; x < Math.min(L, (tx + 1) * T); x += 2) {
        i = (y * L + x) * 4;
        pts.push([px[i] + px[i + 1] + px[i + 2], px[i], px[i + 1], px[i + 2]]);
      }
      pts.sort(function (a, b) { return a[0] - b[0]; });
      fond.push(pts[Math.floor((pts.length - 1) * 0.8)]);
    }
    // Une zone couverte d'encre prend le papier de ses voisines : la plus claire, puis une moyenne.
    var voisins = function (source, choisir) {
      return source.map(function (_, k) {
        var kx = k % cols, ky = Math.floor(k / cols), v = [];
        for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
          var ax = kx + dx, ay = ky + dy;
          if (ax >= 0 && ay >= 0 && ax < cols && ay < rangs) v.push(source[ay * cols + ax]);
        }
        return choisir(v);
      });
    };
    var claire = function (v) { return v.reduce(function (a, b) { return b[0] > a[0] ? b : a; }); };
    var moyenne = function (v) {
      return [0, 1, 2, 3].map(function (k) { return v.reduce(function (s, p) { return s + p[k]; }, 0) / v.length; });
    };
    fond = voisins(voisins(fond, claire), moyenne);
    for (y = 0; y < H; y++) for (x = 0; x < L; x++) {
      var fx = Math.min(cols - 1, Math.max(0, x / T - 0.5)), fy = Math.min(rangs - 1, Math.max(0, y / T - 0.5));
      var x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(cols - 1, x0 + 1), y1 = Math.min(rangs - 1, y0 + 1);
      var px1 = fx - x0, py1 = fy - y0, papier = [0, 0, 0], ecart = 0;
      i = (y * L + x) * 4;
      for (c = 0; c < 3; c++) {
        var haut = fond[y0 * cols + x0][c + 1] * (1 - px1) + fond[y0 * cols + x1][c + 1] * px1;
        var bas = fond[y1 * cols + x0][c + 1] * (1 - px1) + fond[y1 * cols + x1][c + 1] * px1;
        papier[c] = Math.max(1, haut * (1 - py1) + bas * py1);
        ecart = Math.max(ecart, (papier[c] - px[i + c]) / papier[c]);
      }
      var a = Math.min(1, Math.max(0, (ecart - 0.14) / 0.3));
      for (c = 0; c < 3; c++) px[i + c] = a > 0 ? Math.min(255, Math.max(0, (px[i + c] - (1 - a) * papier[c]) / a)) : 255;
      px[i + 3] = Math.round(a * 255);
    }
  }
  // Cadre utile : les lignes et colonnes qui portent vraiment de l'encre, pas un grain isolé.
  var parX = new Array(L).fill(0), parY = new Array(H).fill(0);
  for (y = 0; y < H; y++) for (x = 0; x < L; x++) if (px[(y * L + x) * 4 + 3] > 100) { parX[x]++; parY[y]++; }
  var bornes = function (t) {
    var d = 0, f = t.length - 1;
    while (d <= f && t[d] < 2) d++;
    while (f >= d && t[f] < 2) f--;
    return [Math.max(0, d - 4), Math.min(t.length - 1, f + 4), f >= d];
  };
  var bx = bornes(parX), by = bornes(parY);
  if (!bx[2] || !by[2]) return null;
  return { x: bx[0], y: by[0], largeur: bx[1] - bx[0] + 1, hauteur: by[1] - by[0] + 1 };
}
function detourerImage(src, fini) {
  var img = new Image();
  img.onerror = function () { fini(null); };
  img.onload = function () {
    try {
      var k = Math.min(1, 600 / Math.max(img.width, img.height));
      var L = Math.round(img.width * k), H = Math.round(img.height * k);
      var t = document.createElement('canvas'); t.width = L; t.height = H;
      var g = t.getContext('2d'); g.drawImage(img, 0, 0, L, H);
      var d = g.getImageData(0, 0, L, H), r = detourer(d.data, L, H);
      if (!r) return fini(null);
      g.putImageData(d, 0, 0);
      var s = document.createElement('canvas'); s.width = r.largeur; s.height = r.hauteur;
      s.getContext('2d').drawImage(t, -r.x, -r.y);
      fini(s.toDataURL('image/png'));
    } catch (e) { fini(null); }
  };
  img.src = src;
}
`;

/** Seules les images encodées par l'application entrent dans la page de détourage. */
export const estImageDetourable = (image: string) => /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(image);
