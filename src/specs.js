// Uçak verileri. Gövde ekseni: ileri -Z, sağ +X, yukarı +Y. Boyutlar metre, kütle kg.
// I: [yatış, yunuslama, sapma] ataletleri. gear: tekerlek temas noktaları [x, y, z] (ilk eleman yön veren teker).
export const SPECS = {
  c172: {
    name: 'Cessna 172', role: 'Eğitim uçağı', blurb: 'Yavaş, affedici. İlk uçuş için ideal.',
    mass: 1040, S: 16.2, b: 11, c: 1.49, I: [1285, 1825, 2667],
    CL0: 0.31, CLa: 5.1, stall: 16, CD0: 0.031, k: 0.054, CLf: 0.75, CDf: 0.055, CDg: 0,
    Cma: -1.1, Cmq: -14, Cmde: 1.2, Clp: -0.48, Clda: 0.16, Clb: -0.07, Clr: 0.09, Cnb: 0.07, Cnr: -0.11, Cndr: 0.06, CYb: -0.4,
    prop: { power: 119000, static: 2700, eta: 0.78 }, spool: 2.5,
    maxG: 3.8, vCruise: 57, vApp: 33, vMax: 84, vStall: 25, rollRate: 1.0, retract: false,
    gear: [[0, -1.25, -1.6], [-1.25, -1.25, 0.45], [1.25, -1.25, 0.45]],
    hull: [[0, -0.75, -2.3], [0, 0.4, 5], [-5.4, 0.95, -0.3], [5.4, 0.95, -0.3], [0, 1, 0]],
    cam: 13, sound: 'piston',
  },
  zirai: {
    name: 'Zirai 502', role: 'Çukurova ilaçlama uçağı', blurb: 'Pamuk tarlasının üstünde alçak ve çevik.',
    mass: 3300, S: 29, b: 15.8, c: 1.83, I: [9000, 9500, 17000],
    CL0: 0.35, CLa: 4.9, stall: 16, CD0: 0.036, k: 0.047, CLf: 0.7, CDf: 0.06, CDg: 0,
    Cma: -1.0, Cmq: -15, Cmde: 1.2, Clp: -0.5, Clda: 0.2, Clb: -0.06, Clr: 0.09, Cnb: 0.08, Cnr: -0.13, Cndr: 0.07, CYb: -0.45,
    prop: { power: 560000, static: 13500, eta: 0.78 }, spool: 1.6,
    maxG: 4.5, vCruise: 70, vApp: 39, vMax: 95, vStall: 30, rollRate: 1.5, retract: false,
    gear: [[0, -0.55, 4.7], [-1.55, -1.75, -0.75], [1.55, -1.75, -0.75]], tail: true,
    hull: [[0, -0.6, -4.2], [0, 0.6, 5.6], [-7.8, 0.15, -0.2], [7.8, 0.15, -0.2], [0, 1.4, 0]],
    cam: 18, sound: 'turboprop',
  },
  a320: {
    name: 'Airbus A320', role: 'Yolcu uçağı', blurb: 'Ağır ve sakin. Dönüşünü erkenden planla.',
    mass: 62000, S: 122.6, b: 34.1, c: 4.2, I: [1.3e6, 3.1e6, 4.2e6],
    CL0: 0.25, CLa: 5.5, stall: 15, CD0: 0.021, k: 0.043, CLf: 1.25, CDf: 0.07, CDg: 0.018,
    Cma: -1.3, Cmq: -22, Cmde: 1.35, Clp: -0.48, Clda: 0.12, Clb: -0.09, Clr: 0.1, Cnb: 0.13, Cnr: -0.2, Cndr: 0.1, CYb: -0.7,
    jet: { thrust: 236000 }, spool: 0.45,
    maxG: 2.5, vCruise: 125, vApp: 71, vMax: 185, vStall: 57, rollRate: 0.32, retract: true,
    gear: [[0, -3.6, -11.6], [-3.8, -3.6, 1.1], [3.8, -3.6, 1.1]],
    hull: [[0, -1.4, -17], [0, 1, 19], [-17, 0.4, 4.5], [17, 0.4, 4.5], [0, 2, 0], [-5.75, -2.9, -1.5], [5.75, -2.9, -1.5]],
    cam: 48, sound: 'jet',
  },
  f16: {
    name: 'F-16', role: 'Savaş uçağı', blurb: 'Çok hızlı, çok çevik. Şehri 90 saniyede geçer.',
    mass: 10800, S: 27.9, b: 9.45, c: 3.45, I: [12875, 75674, 85552],
    CL0: 0.05, CLa: 4.0, stall: 26, CD0: 0.019, k: 0.115, CLf: 0.35, CDf: 0.04, CDg: 0.025,
    Cma: -0.5, Cmq: -7, Cmde: 0.95, Clp: -0.4, Clda: 0.1, Clb: -0.05, Clr: 0.06, Cnb: 0.25, Cnr: -0.5, Cndr: 0.12, CYb: -1.1,
    jet: { thrust: 122000 }, spool: 0.8,
    maxG: 8.5, vCruise: 210, vApp: 80, vMax: 340, vStall: 60, rollRate: 3.4, retract: true,
    gear: [[0, -1.75, -3.2], [-1.2, -1.75, 0.75], [1.2, -1.75, 0.75]],
    hull: [[0, -0.2, -8.6], [0, 0.3, 6], [-4.8, 0, 1], [4.8, 0, 1], [0, 1.2, -3]],
    cam: 21, sound: 'jet',
  },
};
export const ORDER = ['c172', 'zirai', 'a320', 'f16'];
