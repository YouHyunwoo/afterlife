// [C7] 텍스처 픽셀 읽기(Texture2D.GetPixel 대응, sRGB 원값). 풀 색과 파편 색이 지형 색 맵을 읽을 때 쓴다.
export function readPixels(texture) {
  const img = texture.image;
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, img.width, img.height).data;
  return { w: img.width, h: img.height, get: (x, y) => { const r = (img.height - 1 - y) * img.width + x; return [d[r * 4] / 255, d[r * 4 + 1] / 255, d[r * 4 + 2] / 255]; } };
}
