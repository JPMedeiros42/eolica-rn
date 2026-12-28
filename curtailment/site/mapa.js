// Mapa 3D: relevo, torres (altura = potência), rotores e partículas de vento.
window.criarMapa = function (caixa, rotulos, geo, prev, aoEscolher, aoPassar) {
  const T = THREE, KX = 10 * Math.cos(5.8 * Math.PI / 180), KZ = 10, LON = -36.75, LAT = -5.85;
  const X = lon => (lon - LON) * KX, Z = lat => -(lat - LAT) * KZ;
  const calmo = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const cena = new T.Scene(); cena.background = new T.Color('#0b4f5c');
  const cam = new T.PerspectiveCamera(38, 1, .1, 400);
  const rend = new T.WebGLRenderer({ antialias: true }); rend.setPixelRatio(Math.min(devicePixelRatio, 2));
  rend.shadowMap.enabled = true; rend.shadowMap.type = T.PCFSoftShadowMap; caixa.append(rend.domElement);
  const ctl = new T.OrbitControls(cam, rend.domElement);
  Object.assign(ctl, { enableDamping: true, dampingFactor: .08, maxPolarAngle: 1.35, minDistance: 6, maxDistance: 75, enableZoom: false });
  // a roda do mouse só dá zoom com Ctrl ou depois de clicar no mapa, para não prender a rolagem da página
  rend.domElement.addEventListener('pointerdown', () => ctl.enableZoom = true);
  caixa.parentElement.addEventListener('pointerleave', () => ctl.enableZoom = false);
  cena.add(new T.HemisphereLight('#fff6e6', '#6b5a4a', .62));
  const sol = new T.DirectionalLight('#fff1d6', .62); sol.position.set(-18, 26, -14); sol.castShadow = true;
  Object.assign(sol.shadow.camera, { left: -24, right: 24, top: 18, bottom: -18, far: 80 }); sol.shadow.mapSize.set(2048, 2048); sol.shadow.bias = -.002; cena.add(sol);

  // --- terreno
  const { nx, ny, lon, lat, alt } = geo, EZ = .0018 * 1.0; // 1 m = 0,0018 un.; na escala real seria 0,00009 (20x)
  const altura = (lo, la) => {
    const x = (lo - lon[0]) / (lon[1] - lon[0]) * (nx - 1), y = (lat[1] - la) / (lat[1] - lat[0]) * (ny - 1);
    const i = Math.max(0, Math.min(ny - 2, y | 0)), j = Math.max(0, Math.min(nx - 2, x | 0)), a = y - i, b = x - j, v = (p, q) => alt[p * nx + q];
    return ((1 - a) * ((1 - b) * v(i, j) + b * v(i, j + 1)) + a * ((1 - b) * v(i + 1, j) + b * v(i + 1, j + 1))) * EZ + .35;
  };
  const cv = document.createElement('canvas'); cv.width = 2048; cv.height = Math.round(2048 * (ny - 1) / (nx - 1));
  const c2 = cv.getContext('2d'), px = ([lo, la]) => [(lo - lon[0]) / (lon[1] - lon[0]) * cv.width, (lat[1] - la) / (lat[1] - lat[0]) * cv.height];
  const tracar = p => { c2.beginPath(); p.forEach((q, i) => c2[i ? 'lineTo' : 'moveTo'](...px(q))); c2.closePath(); };
  tracar(geo.contorno); c2.save(); c2.clip();
  const rampa = [[0, [226, 190, 134]], [120, [205, 155, 96]], [350, [170, 113, 70]], [800, [118, 72, 50]]];
  const cor = h => { let k = 1; while (k < 3 && h > rampa[k][0]) k++; const [a, A] = rampa[k - 1], [b, B] = rampa[k], t = Math.min(1, Math.max(0, (h - a) / (b - a))); return A.map((v, i) => v + (B[i] - v) * t); };
  const img = new ImageData(nx, ny); alt.forEach((h, i) => img.data.set([...cor(h), 255], i * 4));
  const pq = document.createElement('canvas'); pq.width = nx; pq.height = ny; pq.getContext('2d').putImageData(img, 0, 0); c2.imageSmoothingQuality = 'high'; c2.drawImage(pq, 0, 0, cv.width, cv.height);
  c2.strokeStyle = '#5a321d44'; c2.lineWidth = 1.6; geo.municipios.forEach(p => { tracar(p); c2.stroke(); }); c2.restore();
  const tex = new T.CanvasTexture(cv); tex.anisotropy = 8;
  const g = new T.BufferGeometry(), pos = [], uv = [], ix = [];
  for (let i = 0; i < ny; i++) for (let j = 0; j < nx; j++) { const lo = lon[0] + (lon[1] - lon[0]) * j / (nx - 1), la = lat[1] - (lat[1] - lat[0]) * i / (ny - 1); pos.push(X(lo), alt[i * nx + j] * EZ + .35, Z(la)); uv.push(j / (nx - 1), 1 - i / (ny - 1)); }
  for (let i = 0; i < ny - 1; i++) for (let j = 0; j < nx - 1; j++) { const a = i * nx + j; ix.push(a, a + nx, a + 1, a + 1, a + nx, a + nx + 1); }
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals();
  const chao = new T.Mesh(g, new T.MeshLambertMaterial({ map: tex, alphaTest: .5 })); chao.receiveShadow = true; cena.add(chao);
  // parede lateral que segue o contorno
  const pb = [], pi = []; geo.contorno.forEach(([lo, la]) => { const h = altura(lo, la); pb.push(X(lo), h, Z(la), X(lo), -.25, Z(la)); });
  for (let k = 0; k < geo.contorno.length - 1; k++) { const a = k * 2; pi.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
  const pg = new T.BufferGeometry(); pg.setAttribute('position', new T.Float32BufferAttribute(pb, 3)); pg.setIndex(pi); pg.computeVertexNormals();
  cena.add(new T.Mesh(pg, new T.MeshLambertMaterial({ color: '#8a4f30', side: T.DoubleSide })));
  const mar = new T.Mesh(new T.PlaneGeometry(400, 400), new T.MeshBasicMaterial({ color: '#0b4f5c' })); mar.rotation.x = -Math.PI / 2; mar.position.y = -.25; cena.add(mar);

  // --- torres; as muito próximas são afastadas até 0,62 un.
  const pts = prev.usinas.map(u => ({ x: X(u.lon), z: Z(u.lat) }));
  for (let r = 0; r < 60; r++) for (let a = 0; a < pts.length; a++) for (let b = a + 1; b < pts.length; b++) {
    let dx = pts[b].x - pts[a].x, dz = pts[b].z - pts[a].z, d = Math.hypot(dx, dz); if (d < 1e-6) { dx = .01 * (a % 3 - 1) + .003; dz = .01; d = Math.hypot(dx, dz); }
    if (d < .62) { const e = (.62 - d) / 2 / d; pts[a].x -= dx * e; pts[a].z -= dz * e; pts[b].x += dx * e; pts[b].z += dz * e; }
  }
  const cil = new T.CylinderGeometry(1, 1, 1, 14); cil.translate(0, .5, 0);
  const mg = new T.MeshLambertMaterial({ color: '#1fa3b8', emissive: '#063c46' }), mc = new T.MeshLambertMaterial({ color: '#ff4a2e', emissive: '#5a0f04' }), mb = new T.MeshLambertMaterial({ color: '#ffffff', emissive: '#555555', side: T.DoubleSide });
  const f = new T.Shape(); f.moveTo(-.05, 0); f.lineTo(-.085, .2); f.lineTo(-.01, 1.1); f.lineTo(.03, 1.1); f.lineTo(.06, .14); f.lineTo(.05, 0);
  const pa = new T.ShapeGeometry(f);
  const anel = new T.Mesh(new T.RingGeometry(.42, .56, 40), new T.MeshBasicMaterial({ color: '#fff', side: T.DoubleSide })); anel.rotation.x = -Math.PI / 2; anel.visible = false; cena.add(anel);
  const torres = prev.usinas.map((u, i) => {
    const p = pts[i], lo = p.x / KX + LON, la = -p.z / KZ + LAT, y = altura(lo, la), o = new T.Group(); o.position.set(p.x, y, p.z);
    const r = .1 + .1 * Math.sqrt(u.cap / 800), a = new T.Mesh(cil, mg), b = new T.Mesh(cil, mc); a.castShadow = b.castShadow = true; a.scale.set(r, 1, r); b.scale.set(r * 1.12, 1, r * 1.12);
    const cab = new T.Group(), rot = new T.Group(), e = .5 + .5 * Math.sqrt(u.cap / 800); for (let k = 0; k < 3; k++) { const m = new T.Mesh(pa, mb); m.rotation.z = k * 2.0944; rot.add(m); }
    rot.scale.setScalar(e); rot.position.z = r + .06; cab.add(rot); cab.add(new T.Mesh(new T.SphereGeometry(r * .9, 10, 8), mb));
    const alvo = new T.Mesh(new T.CylinderGeometry(.32, .32, 1, 8).translate(0, .5, 0), new T.MeshBasicMaterial({ visible: false })); alvo.userData.i = i;
    o.add(a, b, cab, alvo); cena.add(o); return { o, a, b, cab, rot, alvo, hg: .1, hc: .001, vg: .1, vc: .001, w: 5 };
  });

  // --- vento
  const V = prev.vento; let hAbs = 24;
  const campo = (lo, la, h) => {
    const y = (V.lat0 - la) / V.passo, x = (lo - V.lon0) / V.passo; if (x < 0 || y < 0 || x >= V.nx - 1 || y >= V.ny - 1) return null;
    const t = Math.min(14.99, h / 3), k = t | 0, w = t - k, i = y | 0, j = x | 0, a = y - i, b = x - j;
    const q = m => { const s = n => (1 - a) * ((1 - b) * m[n][i * V.nx + j] + b * m[n][i * V.nx + j + 1]) + a * ((1 - b) * m[n][(i + 1) * V.nx + j] + b * m[n][(i + 1) * V.nx + j + 1]); return s(k) * (1 - w) + s(k + 1) * w; };
    return [q(V.u), q(V.v)];
  };
  const NP = 750, NC = 7, par = [], lp = new Float32Array(NP * (NC - 1) * 6), lc = new Float32Array(NP * (NC - 1) * 6);
  const nasce = p => { p.lo = -38.95 + Math.random() * 4.15; p.la = -7.2 + Math.random() * 2.65; p.t = Math.random() * 90 | 0; p.r = null; };
  for (let i = 0; i < NP; i++) { const p = {}; nasce(p); par.push(p); }
  const lg = new T.BufferGeometry(); lg.setAttribute('position', new T.BufferAttribute(lp, 3)); lg.setAttribute('color', new T.BufferAttribute(lc, 3));
  const linhas = new T.LineSegments(lg, new T.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: .62, blending: T.AdditiveBlending, depthWrite: false })); linhas.frustumCulled = false; cena.add(linhas);
  const sobre = (lo, la) => lo > lon[0] && lo < lon[1] && la > lat[0] && la < lat[1] ? altura(lo, la) + .25 : .5;
  function ventar(n = 1) {
    for (let s = 0; s < n; s++) for (const p of par) {
      const w = campo(p.lo, p.la, hAbs); if (!w || p.t-- < 0) { nasce(p); continue; }
      p.lo += w[0] * .0011; p.la += w[1] * .0011; const q = [X(p.lo), sobre(p.lo, p.la), Z(p.la)];
      if (!p.r) p.r = Array(NC * 3).fill(q); p.r.unshift(q); p.r.length = NC * 3;
    }
    let k = 0; for (const p of par) for (let c = 0; c < NC - 1; c++) for (const d of [c, c + 1]) { const q = p.r ? p.r[Math.min(d * 3, NC * 3 - 1)] : [0, -9, 0], b = (1 - d / NC) * .8; lp.set(q, k); lc.set([b, b, b], k); k += 3; }
    lg.attributes.position.needsUpdate = lg.attributes.color.needsUpdate = true;
  }

  // --- rótulos em HTML
  const rs = geo.cidades.map(([n, la, lo]) => { const s = document.createElement('span'); s.textContent = n; rotulos.append(s); return { s, p: new T.Vector3(X(lo), altura(lo, la) + .1, Z(la)) }; });
  const rus = document.createElement('span'); rus.style.fontWeight = 700; rus.style.fontSize = '15px'; rotulos.append(rus); let sel = null;
  const v3 = new T.Vector3(); let W = 1, H = 1;
  const pousa = (s, p) => { v3.copy(p).project(cam); const x = (v3.x + 1) / 2 * W, y = (1 - v3.y) / 2 * H, ok = v3.z < 1 && x > 0 && x < W - 30 && y > 0 && y < H; s.style.display = ok ? '' : 'none'; s.style.transform = `translate(${x | 0}px,${y | 0}px) translate(-50%,2px)`; };

  // --- câmera
  const VIS = { estado: [[-36.7, -5.98], 42, .74, .28], mato: [[-35.93, -5.3], 15, .95, .7], serra: [[-36.4, -6.05], 13, 1, .6], oeste: [[-37.0, -5.2], 15, .95, .6] };
  let voo = null; const largo = () => W > 960;
  function vista(n, ja) {
    const [[lo, la], d0, inc, az] = VIS[n], d = d0 * Math.max(1, (n === 'estado' ? 1.32 : 1) / (W / H)) * (n === 'estado' && largo() ? 1.1 : 1);
    const s = largo() ? d * .09 : 0, k = largo() ? d * .05 : 0, alvo = new T.Vector3(X(lo) + s * Math.cos(az) - k * Math.sin(az), .5, Z(la) - s * Math.sin(az) - k * Math.cos(az)), de = new T.Vector3(alvo.x + d * Math.sin(az) * Math.sin(inc), d * Math.cos(inc), alvo.z + d * Math.cos(az) * Math.sin(inc));
    if (ja || calmo) { ctl.target.copy(alvo); cam.position.copy(de); ctl.update(); } else voo = { a0: ctl.target.clone(), c0: cam.position.clone(), alvo, de, t: 0 };
  }
  ctl.addEventListener('start', () => voo = null);

  // --- mouse e toque
  const ray = new T.Raycaster(), m2 = new T.Vector2(); let baixo = null;
  const pega = e => { const r = rend.domElement.getBoundingClientRect(); m2.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(m2, cam); const h = ray.intersectObjects(torres.map(t => t.alvo)); return h.length ? h[0].object.userData.i : null; };
  rend.domElement.addEventListener('pointermove', e => { const i = e.pointerType === 'touch' ? null : pega(e); rend.domElement.style.cursor = i == null ? 'grab' : 'pointer'; aoPassar(i, e); });
  rend.domElement.addEventListener('pointerleave', e => aoPassar(null, e));
  rend.domElement.addEventListener('pointerdown', e => baixo = [e.clientX, e.clientY]);
  rend.domElement.addEventListener('pointerup', e => { if (baixo && Math.hypot(e.clientX - baixo[0], e.clientY - baixo[1]) < 6) { const i = pega(e); if (i != null) aoEscolher(i); } });

  const ESC = 1 / 95; // 95 MW por unidade de altura
  function quadro(dt) {
    if (voo) { voo.t = Math.min(1, voo.t + dt / 1.1); const k = 1 - Math.pow(1 - voo.t, 3); ctl.target.lerpVectors(voo.a0, voo.alvo, k); cam.position.lerpVectors(voo.c0, voo.de, k); if (voo.t === 1) voo = null; }
    ctl.update(); const k = calmo ? 1 : 1 - Math.exp(-dt * 7);
    torres.forEach((t, i) => {
      t.vg += (t.hg - t.vg) * k; t.vc += (t.hc - t.vc) * k; const a = Math.max(.02, t.vg), b = Math.max(.001, t.vc);
      t.a.scale.y = a; t.b.scale.y = b; t.b.position.y = a; t.b.visible = b > .012; t.cab.position.y = a + b; t.alvo.scale.y = a + b + .6; if (!calmo) t.rot.rotation.z -= dt * t.w * .45;
      if (i === sel) { anel.position.copy(t.o.position); anel.position.y += .06; v3.copy(t.o.position); v3.y += a + b + .9; pousa(rus, v3.clone()); }
    });
    if (!calmo) ventar(); rs.forEach(r => pousa(r.s, r.p)); rend.render(cena, cam);
  }
  function medir() { W = caixa.clientWidth; H = caixa.clientHeight; if (!W || !H) return; rend.setSize(W, H); cam.aspect = W / H; cam.updateProjectionMatrix(); }
  medir(); vista('estado', true); ventar(40); let ant = 0, visivel = true, larg = W;
  const obs = new ResizeObserver(() => { medir(); if (Math.abs(W - larg) > 60) { larg = W; vista('estado', true); } quadro(0); }); obs.observe(caixa);
  const io = new IntersectionObserver(e => visivel = e[0].isIntersecting); io.observe(caixa);
  if (!window.PARADO) (function laco(t) { requestAnimationFrame(laco); if (visivel) quadro(Math.min(.1, (t - ant) / 1000 || 0)); ant = t; })(0);
  return {
    vista, quadro, campo: (i, h) => campo(prev.usinas[i].lon, prev.usinas[i].lat, h),
    hora(ger, cor, h) { hAbs = h; torres.forEach((t, i) => { t.hg = ger[i] * ESC; t.hc = cor[i] * ESC; const w = campo(prev.usinas[i].lon, prev.usinas[i].lat, h) || [-5, 3]; t.w = Math.hypot(...w); t.cab.rotation.y = Math.atan2(-w[0], w[1]); }); if (calmo) { ventar(20); quadro(1); } },
    escolher(i) { sel = i; anel.visible = i != null; rus.style.display = i == null ? 'none' : ''; rus.textContent = i == null ? '' : prev.usinas[i].nome; if (calmo) quadro(1); }
  };
};
