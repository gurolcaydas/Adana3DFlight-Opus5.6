// Yükseklik verisi. Koordinatlar: x doğu, y yukarı, z güney (metre), başlangıç 37.00K 35.33D.
export const X0 = -12400, X1 = 12400, Z0 = -11000, Z1 = 8800, CELL = 40, TILE = 1000, R = 96000;
export const NX = (X1 - X0) / CELL + 1, NZ = (Z1 - Z0) / CELL + 1, NR = 385, RS = (2 * R) / (NR - 1);

export class Terrain {
  constructor(buffer) {
    this.buffer = buffer;
    this.city = new Int16Array(buffer, 0, NX * NZ);
    this.region = new Int16Array(buffer, NX * NZ * 2, NR * NR);
  }
  inCity(x, z) { return x >= X0 && x <= X1 && z >= Z0 && z <= Z1; }
  // Ekrandaki üçgenlerle birebir aynı ara değer: yollar ve binalar zemine tam oturur.
  cityHeight(x, z) {
    let fx = Math.min(Math.max((x - X0) / CELL, 0), NX - 1.001), fz = Math.min(Math.max((z - Z0) / CELL, 0), NZ - 1.001);
    const i = fx | 0, j = fz | 0; fx -= i; fz -= j;
    const H = this.city, o = j * NX + i, a = H[o], d = H[o + NX + 1];
    return (fz > fx ? a + fz * (H[o + NX] - a) + fx * (d - H[o + NX])
      : a + fx * (H[o + 1] - a) + fz * (d - H[o + 1])) * 0.1;
  }
  regionHeight(x, z) {
    let fx = Math.min(Math.max((x + R) / RS, 0), NR - 1.001), fz = Math.min(Math.max((z + R) / RS, 0), NR - 1.001);
    const i = fx | 0, j = fz | 0; fx -= i; fz -= j;
    const H = this.region, o = j * NR + i;
    return ((H[o] * (1 - fx) + H[o + 1] * fx) * (1 - fz) + (H[o + NR] * (1 - fx) + H[o + NR + 1] * fx) * fz) * 0.25;
  }
  height(x, z) { return this.inCity(x, z) ? this.cityHeight(x, z) : this.regionHeight(x, z); }
}
