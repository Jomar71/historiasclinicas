(() => {
  const STORAGE_KEY = 'historiasClinicasEBS_v1';
  const SESSION_KEY  = 'hc_session_v1';
  const CONFIG_KEY   = 'hcEBS_config_v1';

  // ── Usuarios ──────────────────────────────────────────────────────────
  // admin es el único administrador; los auxiliares son usuarios estándar.
  const USERS = {
    admin:     { password: 'admin2024', nombre: 'Administrador', isAdmin: true },
    auxiliar1: { password: '1234',      nombre: 'Auxiliar 1',    isAdmin: false },
    auxiliar2: { password: '1234',      nombre: 'Auxiliar 2',    isAdmin: false },
  };

  // Utilities
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const pad6 = (n) => String(n).padStart(6, '0');
  const pad2 = (n) => String(n).padStart(2, '0');

  function formatDateISOToDateStr(isoDate) {
    if (!isoDate) return '';
    // isoDate: yyyy-mm-dd
    return isoDate;
  }

  function formatFechaHora(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    const yyyy = d.getFullYear();
    const mm = pad2(d.getMonth() + 1);
    const dd = pad2(d.getDate());
    const hh = pad2(d.getHours());
    const mi = pad2(d.getMinutes());
    return `${yyyy}-${mm}-${dd} ${hh}:${mi}`;
  }

  function calculateAgeFromBirthdate(dateStr) {
    if (!dateStr) return '';
    const birth = new Date(dateStr + 'T00:00:00');
    if (Number.isNaN(birth.getTime())) return '';
    const now = new Date();
    let age = now.getFullYear() - birth.getFullYear();
    const m = now.getMonth() - birth.getMonth();
    if (m < 0 || (m === 0 && now.getDate() < birth.getDate())) age--;
    return age;
  }

  function getTodayLocalISODateTime() {
    const d = new Date();
    const yyyy = d.getFullYear();
    const mm = pad2(d.getMonth() + 1);
    const dd = pad2(d.getDate());
    const hh = pad2(d.getHours());
    const mi = pad2(d.getMinutes());
    return `${yyyy}-${mm}-${dd}T${hh}:${mi}`;
  }

  function getLocalISODateOnly() {
    const d = new Date();
    const yyyy = d.getFullYear();
    const mm = pad2(d.getMonth() + 1);
    const dd = pad2(d.getDate());
    return `${yyyy}-${mm}-${dd}`;
  }

  function safeText(v) {
    return v == null ? '' : String(v);
  }

  function normalizeStr(s) {
    return safeText(s).toLowerCase().trim();
  }

  // State
  let currentUser    = null;
  let histories      = [];
  let editingConsecutivo = null;
  let siteConfig     = {}; // configuración cargada desde localStorage

  // ── Configuración del sitio ───────────────────────────────────────────
  function loadConfig() {
    try {
      const raw = localStorage.getItem(CONFIG_KEY);
      siteConfig = raw ? JSON.parse(raw) : {};
    } catch { siteConfig = {}; }
  }

  function saveConfig(cfg) {
    siteConfig = cfg;
    localStorage.setItem(CONFIG_KEY, JSON.stringify(cfg));
  }

  function applyConfig() {
    // Nombre del sitio en topbar
    const nameEl = $('#brandSiteName');
    if (nameEl) nameEl.textContent = siteConfig.siteName || 'Historias Clínicas';

    // Logo en topbar
    const logoImg  = $('#brandLogoImg');
    const iconDef  = $('#brandIconDefault');
    if (logoImg && iconDef) {
      if (siteConfig.logoDataUrl) {
        logoImg.src = siteConfig.logoDataUrl;
        logoImg.classList.remove('hidden');
        iconDef.classList.add('hidden');
      } else {
        logoImg.classList.add('hidden');
        iconDef.classList.remove('hidden');
      }
    }

    // Contacto
    const emailEl = $('#contactEmailVal');
    const telEl   = $('#contactTelVal');
    const dirEl   = $('#contactDirVal');
    if (emailEl) emailEl.textContent = siteConfig.contactoEmail   || '—';
    if (telEl)   telEl.textContent   = siteConfig.contactoTel     || '—';
    if (dirEl)   dirEl.textContent   = siteConfig.contactoDireccion|| '—';

    // Título del documento
    document.title = (siteConfig.siteName || 'Historias Clínicas') + ' · Plan EBS';
  }

  // DOM
  const loginSection = $('#loginSection');
  const dashboardSection = $('#dashboardSection');
  const nuevaSection = $('#nuevaSection');
  const buscarSection = $('#buscarSection');
  const topbar = $('#topbar');

  const auxNameEl = $('#auxName');

  const statTotal = $('#statTotal');
  const statMonth = $('#statMonth');

  const chartCanvas = $('#chartCanvas');
  let chartInstance = null;

  const navLinks = $$('.nav-link[data-page]');

  // Login
  $('#loginForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const username = $('#username').value.trim();
    const password = $('#password').value;

    const user = USERS[username];
    const errEl = $('#loginError');
    errEl.classList.add('hidden'); // Clear error on new try

    if (!user || user.password !== password) {
      errEl.classList.remove('hidden');
      errEl.textContent = 'Credenciales inválidas. Verifica usuario y contraseña.';
      return;
    }

    currentUser = { username, nombre: user.nombre, isAdmin: !!user.isAdmin };
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(currentUser));

    // Asegurar UI consistente: cerrar modal y mostrar dashboard.
    try { closeModal(); } catch {}

    loginSection.classList.add('hidden');
    topbar.classList.remove('hidden');
    auxNameEl.textContent = currentUser.nombre;

    // Mostrar/ocultar link de admin según rol
    const navAdminLink = $('#navAdmin');
    if (navAdminLink) navAdminLink.classList.toggle('hidden', !currentUser.isAdmin);

    showPage('inicio');
    refreshDashboard();
    prepareNewForm();

    // Cierra menú mobile si está abierto.
    const nav = $('#nav');
    if (nav) nav.classList.remove('open');
  });

  $('#btnLogout').addEventListener('click', (e) => {
    e.preventDefault();
    currentUser = null;
    sessionStorage.removeItem(SESSION_KEY);
    histories = [];
    editingConsecutivo = null;
    loginSection.classList.remove('hidden');
    topbar.classList.add('hidden');
    dashboardSection.classList.add('hidden');
    nuevaSection.classList.add('hidden');
    buscarSection.classList.add('hidden');
    stopChart();
  });

  // Mobile menu
  $('#hamburger').addEventListener('click', () => {
    const nav = $('#nav');
    const isOpen = nav.classList.contains('open');
    nav.classList.toggle('open', !isOpen);
    $('#hamburger').setAttribute('aria-expanded', String(!isOpen));
  });

  // Navigation
  function showPage(page) {
    const pages = {
      inicio:      $('#dashboardSection'),
      nueva:       $('#nuevaSection'),
      buscar:      $('#buscarSection'),
      planCuidado: $('#planCuidadoSection'),
      contacto:    $('#contactoSection'),
      admin:       $('#adminSection'),
    };
    Object.entries(pages).forEach(([k, el]) => {
      if (!el) return;
      if (k === page) el.classList.remove('hidden');
      else el.classList.add('hidden');
    });

    // Active link
    $$('.nav-link[data-page]').forEach((a) => {
      a.classList.toggle('active', a.dataset.page === page);
    });

    // Si entramos al admin, cargar valores actuales
    if (page === 'admin') loadAdminForm();

    // Close mobile nav
    const nav = $('#nav');
    nav.classList.remove('open');
  }

  navLinks.forEach((a) => {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      const page = a.dataset.page;
      showPage(page);
      if (page === 'buscar') renderSearchResults();
    });
  });

  $('#btnNuevaDesdeDash').addEventListener('click', () => {
    showPage('nueva');
    prepareNewForm();
  });
  $('#btnBuscarDesdeDash').addEventListener('click', () => {
    showPage('buscar');
    renderSearchResults();
  });

  // ── Panel de Administración ───────────────────────────────────────────
  function loadAdminForm() {
    $('#adminSiteName').value   = siteConfig.siteName       || '';
    $('#adminNombreAux').value  = siteConfig.nombreAuxiliar || '';
    $('#adminEmail').value      = siteConfig.contactoEmail  || '';
    $('#adminTel').value        = siteConfig.contactoTel    || '';
    $('#adminDireccion').value  = siteConfig.contactoDireccion || '';

    // Logo preview
    if (siteConfig.logoDataUrl) {
      $('#logoPreviewImg').src = siteConfig.logoDataUrl;
      $('#logoPreviewWrap').classList.remove('hidden');
    } else {
      $('#logoPreviewWrap').classList.add('hidden');
    }

    // Firma preview
    if (siteConfig.firmaDataUrl) {
      $('#firmaPreviewImg').src = siteConfig.firmaDataUrl;
      $('#firmaPreviewWrap').classList.remove('hidden');
    } else {
      $('#firmaPreviewWrap').classList.add('hidden');
    }
  }

  function fileToBase64(file) {
    return new Promise((res, rej) => {
      const reader = new FileReader();
      reader.onload  = () => res(reader.result);
      reader.onerror = () => rej(reader.error);
      reader.readAsDataURL(file);
    });
  }

  // Logo upload
  $('#adminLogoInput').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const dataUrl = await fileToBase64(file);
    $('#logoPreviewImg').src = dataUrl;
    $('#logoPreviewWrap').classList.remove('hidden');
    siteConfig.logoDataUrl = dataUrl;
  });

  // Firma upload
  $('#adminFirmaInput').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const dataUrl = await fileToBase64(file);
    $('#firmaPreviewImg').src = dataUrl;
    $('#firmaPreviewWrap').classList.remove('hidden');
    siteConfig.firmaDataUrl = dataUrl;
  });

  // Drag-and-drop en zonas de upload
  ['logoUploadZone', 'firmaUploadZone'].forEach(id => {
    const zone = $('#' + id);
    zone.addEventListener('dragover', e => { e.preventDefault(); zone.classList.add('drag-over'); });
    zone.addEventListener('dragleave', () => zone.classList.remove('drag-over'));
    zone.addEventListener('drop', async e => {
      e.preventDefault();
      zone.classList.remove('drag-over');
      const file = e.dataTransfer.files[0];
      if (!file || !file.type.startsWith('image/')) return;
      const dataUrl = await fileToBase64(file);
      if (id === 'logoUploadZone') {
        $('#logoPreviewImg').src = dataUrl;
        $('#logoPreviewWrap').classList.remove('hidden');
        siteConfig.logoDataUrl = dataUrl;
      } else {
        $('#firmaPreviewImg').src = dataUrl;
        $('#firmaPreviewWrap').classList.remove('hidden');
        siteConfig.firmaDataUrl = dataUrl;
      }
    });
  });

  // Quitar logo
  $('#btnRemoveLogo').addEventListener('click', () => {
    siteConfig.logoDataUrl = null;
    $('#logoPreviewImg').src = '';
    $('#logoPreviewWrap').classList.add('hidden');
    $('#adminLogoInput').value = '';
  });

  // Quitar firma
  $('#btnRemoveFirma').addEventListener('click', () => {
    siteConfig.firmaDataUrl = null;
    $('#firmaPreviewImg').src = '';
    $('#firmaPreviewWrap').classList.add('hidden');
    $('#adminFirmaInput').value = '';
  });

  // Guardar configuración
  $('#btnSaveConfig').addEventListener('click', () => {
    const cfg = {
      ...siteConfig,
      siteName:          $('#adminSiteName').value.trim(),
      nombreAuxiliar:    $('#adminNombreAux').value.trim(),
      contactoEmail:     $('#adminEmail').value.trim(),
      contactoTel:       $('#adminTel').value.trim(),
      contactoDireccion: $('#adminDireccion').value.trim(),
    };
    saveConfig(cfg);
    applyConfig();

    const st = $('#adminStatus');
    st.style.color = 'var(--teal)';
    st.textContent  = '✓ Configuración guardada correctamente.';
    setTimeout(() => { st.textContent = ''; }, 3000);
  });

  // Age sync
  $('#fechaNacimiento').addEventListener('change', () => {
    $('#edadActual').value = calculateAgeFromBirthdate($('#fechaNacimiento').value) || '';
    renderPDFPreview(getFormData());
  });


  // Generate consecutive
  function generateConsecutivoForToday(existing) {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = pad2(now.getMonth() + 1);
    const dd = pad2(now.getDate());
    const datePart = `${yyyy}${mm}${dd}`;

    const todays = existing.filter(h => h.consecutivo && h.consecutivo.startsWith(`HC-${datePart}-`));
    const nums = todays
      .map(h => {
        const p = h.consecutivo.split('-');
        return p[2] ? Number(p[2]) : NaN;
      })
      .filter(n => Number.isFinite(n));

    const next = (nums.length ? Math.max(...nums) + 1 : 1);
    return `HC-${datePart}-${pad6(next)}`;
  }

  function hydrateFormFromHistory(h) {
    editingConsecutivo = h.consecutivo;

    // Generation
    $('#consecutivo').value = h.consecutivo;
    $('#auxiliarFirma').value = h.auxiliar || '';

    // Datos personales
    $('#nombrePaciente').value = h.nombrePaciente || '';
    $('#identificacion').value = h.identificacion || '';
    $('#sexo').value = h.sexo || 'Masculino';
    $('#fechaNacimiento').value = h.fechaNacimiento || '';
    // OJO: operador de coalescencia (??) no debe mezclarse con || sin paréntesis
    $('#edadActual').value = (h.edadActual ?? calculateAgeFromBirthdate(h.fechaNacimiento)) || '';
    $('#estadoCivil').value = h.estadoCivil || 'Soltero';
    $('#direccion').value = h.direccion || '';
    $('#telefono').value = h.telefono || '';
    $('#procedencia').value = h.procedencia || '';
    $('#ocupacion').value = h.ocupacion || '';
    $('#eapb').value = h.eapb || '';

    // Nota auxiliar
    $('#fechaHoraAtencion').value = h.fechaHoraAtencion || getTodayLocalISODateTime();
    $('#ta').value = h.ta || '';
    $('#fc').value = h.fc ?? '';
    $('#fr').value = h.fr ?? '';
    $('#temp').value = h.temp ?? '';
    $('#spo2').value = h.spo2 ?? '';
    $('#motivoConsulta').value = h.motivoConsulta || '';
    $('#enfermedadActual').value = h.enfermedadActual || '';

    const antecedentes = new Set((h.antecedentes || []));
    $$(`#antecedentes input[type="checkbox"]`).forEach(cb => {
      cb.checked = antecedentes.has(cb.value);
    });

    // EBS
    const entornos = new Set(h.planEBS?.entornos || []);
    const barreras = new Set(h.planEBS?.barreras || []);
    const sintomas = new Set(h.planEBS?.sintomas || []);

    $$('input[type="checkbox"][data-ebs="entornos"]').forEach(cb => cb.checked = entornos.has(cb.value));
    $$('input[type="checkbox"][data-ebs="barreras"]').forEach(cb => cb.checked = barreras.has(cb.value));
    $$('input[type="checkbox"][data-ebs="sintomas"]').forEach(cb => cb.checked = sintomas.has(cb.value));

    // Diagnóstico
    $('#diagPrincipal').value = h.diagPrincipal || '';
    $('#diagSecundarios').value = h.diagSecundarios || '';
    $('#planCuidadosEbs').value = h.planCuidadosEbs || '';
    $('#proximaValoracion').value = h.proximaValoracion || '';
    $('#obsFinales').value = h.obsFinales || '';

    renderPDFPreview(h);
  }

  function getFormData() {
    const antecedentes = $$(`#antecedentes input[type="checkbox"]`).filter(cb => cb.checked).map(cb => cb.value);

    const pickEBS = (type) => {
      return $$(`input[type="checkbox"][data-ebs="${type}"]`).filter(cb => cb.checked).map(cb => cb.value);
    };

    return {
      consecutivo: $('#consecutivo').value.trim(),
      auxiliar: $('#auxiliarFirma').value.trim(),
      nombrePaciente: $('#nombrePaciente').value.trim(),
      identificacion: $('#identificacion').value.trim(),
      sexo: $('#sexo').value,
      fechaNacimiento: $('#fechaNacimiento').value,
      edadActual: $('#edadActual').value === '' ? null : Number($('#edadActual').value),
      estadoCivil: $('#estadoCivil').value,
      direccion: $('#direccion').value.trim(),
      telefono: $('#telefono').value.trim(),
      procedencia: $('#procedencia').value.trim(),
      ocupacion: $('#ocupacion').value.trim(),
      eapb: $('#eapb').value.trim(),

      fechaHoraAtencion: $('#fechaHoraAtencion').value,
      ta: $('#ta').value.trim(),
      fc: $('#fc').value === '' ? null : Number($('#fc').value),
      fr: $('#fr').value === '' ? null : Number($('#fr').value),
      temp: $('#temp').value === '' ? null : Number($('#temp').value),
      spo2: $('#spo2').value === '' ? null : Number($('#spo2').value),
      motivoConsulta: $('#motivoConsulta').value.trim(),
      enfermedadActual: $('#enfermedadActual').value.trim(),
      antecedentes,

      planEBS: {
        entornos: pickEBS('entornos'),
        barreras: pickEBS('barreras'),
        sintomas: pickEBS('sintomas'),
      },

      diagPrincipal: $('#diagPrincipal').value.trim(),
      diagSecundarios: $('#diagSecundarios').value.trim(),
      planCuidadosEbs: $('#planCuidadosEbs').value.trim(),
      proximaValoracion: $('#proximaValoracion').value,
      obsFinales: $('#obsFinales').value.trim(),

      creadoEn: editingConsecutivo ? undefined : new Date().toISOString(),
      actualizadoEn: new Date().toISOString(),
    };
  }

  function validateHistoria(h) {
    const errs = [];
    if (!h.nombrePaciente) errs.push('Nombre del paciente es obligatorio.');
    if (!h.identificacion) errs.push('Identificación es obligatoria.');
    if (!h.diagPrincipal) errs.push('Diagnóstico principal es obligatorio.');
    if (!h.planCuidadosEbs) errs.push('Plan de cuidados EBS detallado es obligatorio.');
    return errs;
  }

  function prepareNewForm() {
    editingConsecutivo = null;
    // Generate consecutive based on existing histories
    const c = generateConsecutivoForToday(histories);
    $('#consecutivo').value = c;
    $('#auxiliarFirma').value = currentUser?.nombre || '';

    // reset fields
    $('#nombrePaciente').value = '';
    $('#identificacion').value = '';
    $('#sexo').value = 'Masculino';
    $('#fechaNacimiento').value = '';
    $('#edadActual').value = '';
    $('#estadoCivil').value = 'Soltero';
    $('#direccion').value = '';
    $('#telefono').value = '';
    $('#procedencia').value = '';
    $('#ocupacion').value = '';
    $('#eapb').value = '';

    $('#fechaHoraAtencion').value = getTodayLocalISODateTime();
    $('#ta').value = '';
    $('#fc').value = '';
    $('#fr').value = '';
    $('#temp').value = '';
    $('#spo2').value = '';
    $('#motivoConsulta').value = '';
    $('#enfermedadActual').value = '';

    $$(`#antecedentes input[type="checkbox"]`).forEach(cb => cb.checked = false);

    $$('input[type="checkbox"][data-ebs]').forEach(cb => cb.checked = false);

    $('#diagPrincipal').value = '';
    $('#diagSecundarios').value = '';
    $('#planCuidadosEbs').value = '';
    $('#proximaValoracion').value = '';
    $('#obsFinales').value = '';

    renderPDFPreview(getFormData());
    $('#saveStatus').textContent = '';
  }

  // Preview rendering
  function renderPDFPreview(h) {
    const preview = $('#pdfPreview');
    if (!h || !h.nombrePaciente) {
      preview.innerHTML = `<div class="muted">Complete el formulario para ver la vista previa.</div>`;
      return;
    }

    const entornos = (h.planEBS?.entornos || []).join(', ');
    const barreras = (h.planEBS?.barreras || []).join(', ');
    const sintomas = (h.planEBS?.sintomas || []).join(', ');

    preview.innerHTML = `
      <div class="pdf-title">HISTORIA CLÍNICA - AUXILIAR DE ENFERMERÍA</div>
      <div class="pdf-grid">
        <div class="pdf-item"><b>Consecutivo</b>${safeText(h.consecutivo)}</div>
        <div class="pdf-item"><b>Fecha/Hora atención</b>${formatFechaHora(h.fechaHoraAtencion)}</div>
        <div class="pdf-item"><b>Paciente</b>${safeText(h.nombrePaciente)}</div>
        <div class="pdf-item"><b>Identificación</b>${safeText(h.identificacion)}</div>
        <div class="pdf-item"><b>Sexo</b>${safeText(h.sexo)}</div>
        <div class="pdf-item"><b>Fecha Nacimiento</b>${safeText(h.fechaNacimiento)}</div>
        <div class="pdf-item"><b>Edad Actual</b>${safeText(h.edadActual ?? '')}</div>
        <div class="pdf-item"><b>Estado Civil</b>${safeText(h.estadoCivil)}</div>
        <div class="pdf-item"><b>Dirección</b>${safeText(h.direccion)}</div>
        <div class="pdf-item"><b>Teléfono</b>${safeText(h.telefono)}</div>
        <div class="pdf-item"><b>Procedencia</b>${safeText(h.procedencia)}</div>
        <div class="pdf-item"><b>Ocupación</b>${safeText(h.ocupacion)}</div>
        <div class="pdf-item" style="grid-column: 1 / -1;"><b>EAPB</b>${safeText(h.eapb)}</div>
      </div>

      <div class="pdf-section">
        <h4>NOTA AUXILIAR DE ENFERMERÍA</h4>
        <div class="pdf-list">
          Signos vitales: TA ${safeText(h.ta)} · FC ${safeText(h.fc)} lpm · FR ${safeText(h.fr)} rpm · Temp ${safeText(h.temp)} °C · SpO2 ${safeText(h.spo2)} %
          
          <br><br>
          Motivo de consulta:
          ${safeText(h.motivoConsulta)}
          <br><br>
          Enfermedad actual:
          ${safeText(h.enfermedadActual)}
          <br><br>
          Antecedentes: ${((h.antecedentes || []).length ? (h.antecedentes || []).join(', ') : '—')}
        </div>
      </div>

      <div class="pdf-section">
        <h4>PLAN DE CUIDADOS EBS</h4>
        <div class="pdf-list">
          ENTORNOS: ${entornos || '—'}
          <br>
          BARRERAS: ${barreras || '—'}
          <br>
          SÍNTOMAS: ${sintomas || '—'}
          <br><br>
          Plan detallado:
          ${safeText(h.planCuidadosEbs)}
        </div>
      </div>

      <div class="pdf-section">
        <h4>DIAGNÓSTICO Y PLAN</h4>
        <div class="pdf-list">
          Diagnóstico principal: ${safeText(h.diagPrincipal)}
          <br>
          Diagnósticos secundarios: ${safeText(h.diagSecundarios) || '—'}
          <br>
          Próxima valoración: ${safeText(h.proximaValoracion) || '—'}
          <br><br>
          Observaciones finales:
          ${safeText(h.obsFinales) || '—'}
        </div>
      </div>

      <div class="signature">
        <div class="sig-box">Firma auxiliar: ${safeText(h.auxiliar || '')}</div>
        <div class="sig-box" style="width: 45%;">Consecutivo: ${safeText(h.consecutivo || '')}</div>
      </div>
    `;
  }

  // Auto preview updates on changes
  const form = $('#historiaForm');
  form.addEventListener('input', () => {
    const h = getFormData();
    renderPDFPreview(h);
  });

  // Save
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const h = getFormData();

    const errs = validateHistoria(h);
    const status = $('#saveStatus');
    if (errs.length) {
      status.style.color = 'var(--danger)';
      status.textContent = errs.join(' ');
      return;
    }

    const existingIndex = histories.findIndex(x => x.consecutivo === h.consecutivo);
    if (existingIndex >= 0) {
      // keep createdEn if exists
      const prev = histories[existingIndex];
      histories[existingIndex] = { ...prev, ...h };
    } else {
      histories.push(h);
    }

    persistHistories();
    status.style.color = '#0C6B63';
    status.textContent = 'Historia guardada correctamente.';

    // Update dashboard and search results
    refreshDashboard();
    renderSearchResults();
  });

  function persistHistories() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(histories));
  }

  // PDF download — genera el PDF directamente con jsPDF (sin html2canvas)
  // para garantizar contenido visible en el archivo descargado.
  function downloadPDFForHistory(h) {
    return new Promise((resolve, reject) => {
      try {
        // Acceder a jsPDF desde el bundle html2pdf (que lo expone globalmente)
        const { jsPDF } = window.jspdf;
        const doc = new jsPDF({ unit: 'mm', format: 'letter', orientation: 'portrait' });

        const entornos = (h.planEBS?.entornos || []).join(', ');
        const barreras = (h.planEBS?.barreras || []).join(', ');
        const sintomas  = (h.planEBS?.sintomas  || []).join(', ');

        const W = 215.9; // ancho carta en mm
        const margin = 15;
        const contentW = W - margin * 2;
        let y = 15;

        // ── Helpers ───────────────────────────────────────────────────────────
        function checkPageBreak(needed = 10) {
          if (y + needed > 270) {
            doc.addPage();
            y = 15;
          }
        }

        function sectionHeader(title) {
          checkPageBreak(12);
          doc.setFillColor(241, 245, 249);
          doc.rect(margin, y, contentW, 8, 'F');
          doc.setDrawColor(226, 232, 240);
          doc.rect(margin, y, contentW, 8, 'S');
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(9);
          doc.setTextColor(15, 23, 42);
          doc.text(title.toUpperCase(), margin + 3, y + 5.5);
          y += 9;
        }

        function labelValue(label, value, xOffset = 0, yOverride = null) {
          const posY = yOverride !== null ? yOverride : y;
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(8);
          doc.setTextColor(100, 116, 139);
          doc.text(label + ':', margin + xOffset, posY);
          doc.setFont('helvetica', 'normal');
          doc.setTextColor(15, 23, 42);
          doc.text(String(value || '—'), margin + xOffset, posY + 4);
        }

        function multilineText(label, value, indent = 0) {
          checkPageBreak(14);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(9);
          doc.setTextColor(15, 23, 42);
          doc.text(label, margin + indent, y);
          y += 5;
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(9);
          const lines = doc.splitTextToSize(String(value || '—'), contentW - indent - 2);
          lines.forEach(line => {
            checkPageBreak(6);
            doc.text(line, margin + indent + 2, y);
            y += 5;
          });
          y += 2;
        }

        // ── ENCABEZADO ────────────────────────────────────────────────────────
        // Línea teal superior
        doc.setFillColor(13, 148, 136);
        doc.rect(margin, y, contentW, 1.5, 'F');
        y += 5;

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(16);
        doc.setTextColor(13, 148, 136);
        doc.text('HISTORIA CLÍNICA', margin, y);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.setTextColor(100, 116, 139);
        doc.text('Plan EBS · Auxiliar de Enfermería', margin, y + 6);

        // Consecutivo — derecha
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(13);
        doc.setTextColor(13, 148, 136);
        doc.text(String(h.consecutivo || ''), W - margin, y, { align: 'right' });
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(100, 116, 139);
        doc.text('Atención: ' + formatFechaHora(h.fechaHoraAtencion), W - margin, y + 6, { align: 'right' });

        y += 14;
        doc.setDrawColor(13, 148, 136);
        doc.setLineWidth(0.5);
        doc.line(margin, y, W - margin, y);
        y += 6;

        // ── DATOS DEL PACIENTE ────────────────────────────────────────────────
        doc.setFillColor(248, 250, 252);
        doc.rect(margin, y, contentW, 38, 'F');
        doc.setDrawColor(226, 232, 240);
        doc.rect(margin, y, contentW, 38, 'S');
        y += 4;

        const col = contentW / 3;

        // Fila 1
        labelValue('Paciente',       h.nombrePaciente,               0);
        labelValue('Identificación', h.identificacion,               col);
        labelValue('Sexo',           h.sexo,                         col * 2);
        y += 10;

        // Fila 2
        labelValue('Fecha Nacimiento', h.fechaNacimiento || '—',     0);
        labelValue('Edad Actual',      (h.edadActual ?? '—') + ' años', col);
        labelValue('Estado Civil',     h.estadoCivil,                col * 2);
        y += 10;

        // Fila 3
        labelValue('Teléfono',   h.telefono   || '—',  0);
        labelValue('Dirección',  h.direccion  || '—',  col);
        labelValue('Procedencia',h.procedencia|| '—',  col * 2);
        y += 10;

        // Fila 4
        labelValue('Ocupación',  h.ocupacion  || '—',  0);
        labelValue('EAPB',       h.eapb       || '—',  col);
        y += 8;

        // ── SIGNOS VITALES ────────────────────────────────────────────────────
        sectionHeader('Nota Auxiliar de Enfermería y Signos Vitales');

        // Tabla signos vitales
        const vitales = [
          ['T.A.',  h.ta   || '—'],
          ['F.C.',  h.fc   ? h.fc  + ' lpm' : '—'],
          ['F.R.',  h.fr   ? h.fr  + ' rpm' : '—'],
          ['Temp',  h.temp ? h.temp + ' °C'  : '—'],
          ['SpO2',  h.spo2 ? h.spo2 + '%'    : '—'],
        ];
        const cellW = contentW / vitales.length;
        checkPageBreak(18);
        doc.setFillColor(248, 250, 252);
        doc.rect(margin, y, contentW, 14, 'F');
        doc.setDrawColor(226, 232, 240);
        vitales.forEach(([lbl, val], i) => {
          const cx = margin + cellW * i;
          doc.rect(cx, y, cellW, 14, 'S');
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(8);
          doc.setTextColor(100, 116, 139);
          doc.text(lbl + ':', cx + 2, y + 5);
          doc.setFont('helvetica', 'normal');
          doc.setTextColor(15, 23, 42);
          doc.setFontSize(10);
          doc.text(String(val), cx + 2, y + 11);
        });
        y += 18;

        multilineText('Motivo de consulta:', h.motivoConsulta   || '—');
        multilineText('Enfermedad actual:',  h.enfermedadActual || '—');
        multilineText('Antecedentes:',
          (h.antecedentes || []).length ? h.antecedentes.join(', ') : 'Ninguno');

        // ── PLAN EBS ──────────────────────────────────────────────────────────
        sectionHeader('Plan de Cuidados EBS');

        const ebsCol = contentW / 3;
        checkPageBreak(22);
        [['ENTORNOS', entornos || '—'],
         ['BARRERAS', barreras || '—'],
         ['SÍNTOMAS', sintomas  || '—']].forEach(([lbl, val], i) => {
          const cx = margin + ebsCol * i;
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(8);
          doc.setTextColor(100, 116, 139);
          doc.text(lbl + ':', cx, y);
          doc.setFont('helvetica', 'normal');
          doc.setTextColor(15, 23, 42);
          const lines = doc.splitTextToSize(String(val), ebsCol - 4);
          lines.slice(0, 3).forEach((ln, li) => doc.text(ln, cx, y + 5 + li * 4.5));
        });
        y += 20;

        multilineText('Plan detallado:', h.planCuidadosEbs || '—');

        // ── DIAGNÓSTICO ───────────────────────────────────────────────────────
        sectionHeader('Diagnóstico y Plan de Seguimiento');
        multilineText('Diagnóstico Principal:',    h.diagPrincipal    || '—');
        multilineText('Diagnósticos Secundarios:', h.diagSecundarios  || '—');
        multilineText('Próxima Valoración:',       h.proximaValoracion|| '—');
        multilineText('Observaciones Finales:',    h.obsFinales       || '—');

        // ── FIRMAS ────────────────────────────────────────────────────────────
        checkPageBreak(30);
        y += 10;
        const sigW = contentW * 0.42;
        const sig1X = margin;
        const sig2X = W - margin - sigW;

        doc.setDrawColor(148, 163, 184);
        doc.setLineWidth(0.4);
        doc.line(sig1X, y, sig1X + sigW, y);
        doc.line(sig2X, y, sig2X + sigW, y);
        y += 5;

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9);
        doc.setTextColor(30, 41, 59);
        doc.text('Firma Auxiliar de Enfermería', sig1X + sigW / 2, y, { align: 'center' });
        doc.text('Firma Paciente / Acompañante', sig2X + sigW / 2, y, { align: 'center' });

        if (h.auxiliar) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(8);
          doc.setTextColor(100, 116, 139);
          doc.text(String(h.auxiliar), sig1X + sigW / 2, y + 5, { align: 'center' });
        }

        // ── GUARDAR ───────────────────────────────────────────────────────────
        doc.save(`${h.consecutivo || 'historia'}.pdf`);
        resolve();
      } catch (err) {
        reject(err);
      }
    });
  }

  $('#btnDescargar').addEventListener('click', () => {
    const h = getFormData();
    const errs = validateHistoria(h);
    const status = $('#saveStatus');
    if (errs.length) {
      status.style.color = 'var(--danger)';
      status.textContent = 'No se puede descargar PDF: ' + errs.join(' ');
      return;
    }
    downloadPDFForHistory(h).catch(err => {
      status.style.color = 'var(--danger)';
      status.textContent = 'Error al generar PDF: ' + (err?.message || err);
    });
  });

  // Load histories & seed examples
  function seedExamplesIfEmpty() {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length) {
          histories = parsed;
          return;
        }
      } catch { /* ignore */ }
    }

    // 3 example histories
    const example1 = {
      consecutivo: 'HC-20240501-000001',
      auxiliar: 'Auxiliar 1',
      nombrePaciente: 'Juan Carlos Rodríguez',
      identificacion: '1012345678',
      sexo: 'Masculino',
      fechaNacimiento: '1968-02-14',
      edadActual: calculateAgeFromBirthdate('1968-02-14'),
      estadoCivil: 'Casado',
      direccion: 'Av. Siempre Viva 123',
      telefono: '3123456789',
      procedencia: 'Urbano',
      ocupacion: 'Conductor',
      eapb: 'Nueva EPS',

      fechaHoraAtencion: '2024-05-01T10:30',
      ta: '120/80',
      fc: 78,
      fr: 18,
      temp: 36.6,
      spo2: 96,
      motivoConsulta: 'Dolor torácico leve y disnea al esfuerzo.',
      enfermedadActual: 'Paciente refiere episodios de disnea progresiva y dolor opresivo intermitente desde hace 3 días. Niega fiebre.',
      antecedentes: ['HTA', 'Alergias'],

      planEBS: {
        entornos: [
          'Entorno físico: Hospitalario',
          'Entorno social: Acompañamiento familiar',
          'Entorno institucional: Remisión a especialista',
        ],
        barreras: [
          'Culturales: Desconocimiento de enfermedad',
          'Cognitivas: Baja adherencia al tratamiento',
        ],
        sintomas: [
          'Respiratorios: Disnea',
          'Dolor: Agudo',
          'Dolor: Irradiado',
        ],
      },

      diagPrincipal: 'Síndrome coronario agudo (sospecha)',
      diagSecundarios: 'Hipertensión arterial; riesgo cardiovascular.',
      planCuidadosEbs: 'Monitorizar signos vitales seriados, controlar dolor y disnea. Educar sobre signos de alarma y adherencia al tratamiento. Coordinar remisión a cardiología y seguimiento de medicación.',
      proximaValoracion: '2024-05-03',
      obsFinales: 'Paciente hemodinámicamente estable al examen. Se deja plan y educación brindada al acompañante.',
      creadoEn: new Date().toISOString(),
      actualizadoEn: new Date().toISOString(),
    };

    const example2 = {
      consecutivo: 'HC-20240512-000002',
      auxiliar: 'Auxiliar 2',
      nombrePaciente: 'María Fernanda Pérez',
      identificacion: '52590312',
      sexo: 'Femenino',
      fechaNacimiento: '1956-09-07',
      edadActual: calculateAgeFromBirthdate('1956-09-07'),
      estadoCivil: 'Viudo',
      direccion: 'Calle 40 # 18-55',
      telefono: '3007788991',
      procedencia: 'Rural',
      ocupacion: 'Oficios del hogar',
      eapb: 'Comfenalco Valle',

      fechaHoraAtencion: '2024-05-12T15:20',
      ta: '140/90',
      fc: 88,
      fr: 20,
      temp: 37.1,
      spo2: 93,
      motivoConsulta: 'Tos y disnea nocturna.',
      enfermedadActual: 'Refiere tos persistente y expectoración amarillenta desde hace 1 semana. Refiere dificultad para dormir por disnea. Sin diarrea.',
      antecedentes: ['EPOC'],

      planEBS: {
        entornos: [
          'Entorno físico: Ambulatorio',
          'Entorno social: Red de apoyo',
          'Entorno institucional: Urgencias',
        ],
        barreras: [
          'Geográficas: Dificultad de transporte',
          'Económicas: Medicamentos no cubiertos',
        ],
        sintomas: [
          'Respiratorios: Disnea',
          'Respiratorios: Tos',
          'Respiratorios: Expectoración',
        ],
      },

      diagPrincipal: 'Exacerbación de EPOC',
      diagSecundarios: 'Infección respiratoria aguda (descartar).',
      planCuidadosEbs: 'Valorar respuesta al tratamiento, administrar nebulizaciones según orden médica y controlar saturación. Enseñar técnica de inhaladores y medidas de autocuidado. Gestionar opciones de medicamentos cubiertos por la EAPB y organizar transporte para control.',
      proximaValoracion: '2024-05-15',
      obsFinales: 'SpO2 mejora ligeramente tras intervención. Paciente verbaliza comprensión de indicaciones.',
      creadoEn: new Date().toISOString(),
      actualizadoEn: new Date().toISOString(),
    };

    const example3 = {
      consecutivo: 'HC-20240525-000003',
      auxiliar: 'Auxiliar 1',
      nombrePaciente: 'Carlos Andrés Gómez',
      identificacion: '80011223344',
      sexo: 'Masculino',
      fechaNacimiento: '1982-11-22',
      edadActual: calculateAgeFromBirthdate('1982-11-22'),
      estadoCivil: 'Unión Libre',
      direccion: 'Zona Industrial 7',
      telefono: '3011112233',
      procedencia: 'Urbano',
      ocupacion: 'Bodeguero',
      eapb: 'Salud Total',

      fechaHoraAtencion: '2024-05-25T09:05',
      ta: '110/70',
      fc: 72,
      fr: 16,
      temp: 36.4,
      spo2: 97,
      motivoConsulta: 'Mareo y cefalea intermitente.',
      enfermedadActual: 'Refiere episodios de mareo al levantarse y cefalea moderada desde ayer. Niega convulsiones. Refiere ansiedad por insomnio.',
      antecedentes: ['Diabetes', 'Cardiopatías'],

      planEBS: {
        entornos: [
          'Entorno físico: Domiciliario',
          'Entorno social: Aislamiento social',
          'Entorno institucional: Remisión a especialista',
        ],
        barreras: [
          'Cognitivas: Deterioro cognitivo',
          'Culturales: Creencias religiosas',
        ],
        sintomas: [
          'Neurológicos: Mareo',
          'Neurológicos: Cefalea',
          'Psicológicos: Insomnio',
          'Psicológicos: Ansiedad',
        ],
      },

      diagPrincipal: 'Trastorno ansioso con cefalea tensional (valoración)',
      diagSecundarios: 'Diabetes mellitus tipo 2; cardiopatía en seguimiento.',
      planCuidadosEbs: 'Realizar educación en higiene del sueño, promover pausas activas e hidratación. Controlar signos vitales y glicemias según protocolo. Apoyar adherencia al tratamiento, reforzar comprensión con lenguaje sencillo y coordinar remisión según hallazgos.',
      proximaValoracion: '2024-05-28',
      obsFinales: 'Paciente refiere mejoría subjetiva tras educación. Se recomienda control y seguimiento.',
      creadoEn: new Date().toISOString(),
      actualizadoEn: new Date().toISOString(),
    };

    histories = [example1, example2, example3];
    localStorage.setItem(STORAGE_KEY, JSON.stringify(histories));
  }

  // Dashboard
  function refreshDashboard() {
    const total = histories.length;
    statTotal.textContent = String(total);

    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = now.getMonth();

    const monthCount = histories.filter(h => {
      const d = new Date(h.fechaHoraAtencion);
      if (Number.isNaN(d.getTime())) return false;
      return d.getFullYear() === yyyy && d.getMonth() === mm;
    }).length;
    statMonth.textContent = String(monthCount);

    // Chart: last 7 days
    const labels = [];
    const counts = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
      labels.push(key.slice(5));
      const c = histories.filter(h => {
        const dh = new Date(h.fechaHoraAtencion);
        if (Number.isNaN(dh.getTime())) return false;
        const k = `${dh.getFullYear()}-${pad2(dh.getMonth() + 1)}-${pad2(dh.getDate())}`;
        return k === key;
      }).length;
      counts.push(c);
    }

    renderChart(labels, counts);
  }

  function stopChart() {
    if (chartInstance) {
      chartInstance.destroy();
      chartInstance = null;
    }
  }

  function renderChart(labels, data) {
    const ctx = chartCanvas.getContext('2d');
    stopChart();

    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const tickColor = isDark ? '#94a3b8' : '#475569';
    const gridColor = isDark ? 'rgba(45, 212, 191, 0.08)' : 'rgba(13, 148, 136, 0.06)';
    const primaryColor = isDark ? '#2dd4bf' : '#0d9488';
    const primaryLight = isDark ? 'rgba(45, 212, 191, 0.2)' : 'rgba(13, 148, 136, 0.25)';

    chartInstance = new Chart(ctx, {
      type: 'bar',
      data: {
        labels,
        datasets: [{
          label: 'Historias',
          data,
          backgroundColor: primaryLight,
          borderColor: primaryColor,
          borderWidth: 1.5,
          borderRadius: 10,
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: { enabled: true },
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: tickColor } },
          y: { beginAtZero: true, ticks: { color: tickColor, precision: 0 }, grid: { color: gridColor } }
        }
      }
    });
  }

  // Buscar
  function matchHistoria(h, criteria) {
    const nombre = normalizeStr(criteria.nombre);
    const ident = normalizeStr(criteria.ident);
    const consec = normalizeStr(criteria.consec);
    const diag = normalizeStr(criteria.diag);

    if (nombre && !normalizeStr(h.nombrePaciente).includes(nombre)) return false;
    if (ident && !normalizeStr(h.identificacion).includes(ident)) return false;
    if (consec && !normalizeStr(h.consecutivo).includes(consec)) return false;
    if (diag && !normalizeStr(h.diagPrincipal).includes(diag)) return false;

    // Dates: compare with fechaHoraAtencion
    const d = new Date(h.fechaHoraAtencion);
    if (!Number.isNaN(d.getTime())) {
      if (criteria.desde) {
        const desdeD = new Date(criteria.desde + 'T00:00:00');
        if (d < desdeD) return false;
      }
      if (criteria.hasta) {
        const hastaD = new Date(criteria.hasta + 'T23:59:59');
        if (d > hastaD) return false;
      }
    }

    return true;
  }

  function getSearchCriteria() {
    return {
      nombre: $('#qNombre').value,
      ident: $('#qIdent').value,
      desde: $('#qDesde').value,
      hasta: $('#qHasta').value,
      consec: $('#qConsec').value,
      diag: $('#qDiag').value,
    };
  }

  const resultBody = $('#resultBody');
  const noResults = $('#noResults');

  function renderSearchResults() {
    const criteria = getSearchCriteria();

    const results = histories
      .slice()
      .sort((a, b) => {
        const da = new Date(a.fechaHoraAtencion).getTime();
        const db = new Date(b.fechaHoraAtencion).getTime();
        return (db || 0) - (da || 0);
      })
      .filter(h => matchHistoria(h, criteria));

    resultBody.innerHTML = '';

    if (!results.length) {
      noResults.classList.remove('hidden');
      return;
    }
    noResults.classList.add('hidden');

    for (const h of results) {
      const tr = document.createElement('tr');

      const fecha = (() => {
        const d = new Date(h.fechaHoraAtencion);
        if (Number.isNaN(d.getTime())) return '';
        return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
      })();

      tr.innerHTML = `
        <td>${safeText(h.consecutivo)}</td>
        <td>${fecha}</td>
        <td>${safeText(h.nombrePaciente)}</td>
        <td>${safeText(h.identificacion)}</td>
        <td>${safeText(h.diagPrincipal)}</td>
        <td>
          <div class="table-actions">
            <button class="btn" type="button" data-action="ver" data-consec="${safeText(h.consecutivo)}"><i class="fa-solid fa-eye"></i> Ver detalle</button>
            <button class="btn btn-primary" type="button" data-action="editar" data-consec="${safeText(h.consecutivo)}"><i class="fa-solid fa-pen-to-square"></i> Editar</button>
            <button class="btn" type="button" data-action="pdf" data-consec="${safeText(h.consecutivo)}"><i class="fa-solid fa-file-arrow-down"></i> PDF</button>
            <button class="btn btn-danger" type="button" data-action="eliminar" data-consec="${safeText(h.consecutivo)}"><i class="fa-solid fa-trash"></i> Eliminar</button>
          </div>
        </td>
      `;
      resultBody.appendChild(tr);
    }
  }

  $('#buscarForm').addEventListener('submit', (e) => {
    e.preventDefault();
    renderSearchResults();
  });

  $('#btnLimpiarBuscar').addEventListener('click', () => {
    $('#qNombre').value = '';
    $('#qIdent').value = '';
    $('#qDesde').value = '';
    $('#qHasta').value = '';
    $('#qConsec').value = '';
    $('#qDiag').value = '';
    renderSearchResults();
  });

  // Modal
  const modalBackdrop = $('#modalBackdrop');
  const modalBody = $('#modalBody');
  const modalClose = $('#modalClose');
  const modalEditar = $('#modalEditar');
  const modalDescargar = $('#modalDescargar');
  const modalEliminar = $('#modalEliminar');
  let modalConsecutivo = null;

  function openModalForHistory(h) {
    modalConsecutivo = h.consecutivo;
    modalBody.innerHTML = `
      <div class="pdf-grid">
        <div class="pdf-item"><b>Consecutivo</b>${safeText(h.consecutivo)}</div>
        <div class="pdf-item"><b>Fecha/Hora</b>${formatFechaHora(h.fechaHoraAtencion)}</div>
        <div class="pdf-item"><b>Paciente</b>${safeText(h.nombrePaciente)}</div>
        <div class="pdf-item"><b>Identificación</b>${safeText(h.identificacion)}</div>
        <div class="pdf-item"><b>Sexo / Edad</b>${safeText(h.sexo)} · ${safeText(h.edadActual ?? '')}</div>
        <div class="pdf-item"><b>Estado civil</b>${safeText(h.estadoCivil)}</div>
        <div class="pdf-item" style="grid-column:1/-1;"><b>EAPB</b>${safeText(h.eapb)}</div>
      </div>

      <div class="pdf-section">
        <h4>NOTA AUXILIAR</h4>
        <div class="pdf-list">
          TA ${safeText(h.ta)} · FC ${safeText(h.fc)} · FR ${safeText(h.fr)} · Temp ${safeText(h.temp)} · SpO2 ${safeText(h.spo2)}
          <br><br>
          Motivo: ${safeText(h.motivoConsulta)}
          <br><br>
          Enfermedad actual: ${safeText(h.enfermedadActual)}
          <br><br>
          Antecedentes: ${((h.antecedentes || []).length ? (h.antecedentes || []).join(', ') : '—')}
        </div>
      </div>

      <div class="pdf-section">
        <h4>PLAN EBS</h4>
        <div class="pdf-list">
          ENTORNOS: ${(h.planEBS?.entornos || []).join(', ') || '—'}
          <br>
          BARRERAS: ${(h.planEBS?.barreras || []).join(', ') || '—'}
          <br>
          SÍNTOMAS: ${(h.planEBS?.sintomas || []).join(', ') || '—'}
          <br><br>
          Plan detallado: ${safeText(h.planCuidadosEbs)}
        </div>
      </div>

      <div class="pdf-section">
        <h4>DIAGNÓSTICO Y PLAN</h4>
        <div class="pdf-list">
          Principal: ${safeText(h.diagPrincipal)}
          <br>
          Secundarios: ${safeText(h.diagSecundarios) || '—'}
          <br>
          Próxima valoración: ${safeText(h.proximaValoracion) || '—'}
          <br><br>
          Observaciones: ${safeText(h.obsFinales) || '—'}
        </div>
      </div>

      <div class="signature">
        <div class="sig-box">Firma auxiliar: ${safeText(h.auxiliar || '')}</div>
      </div>
    `;
    modalBackdrop.classList.remove('hidden');
    $('#modalTitle').textContent = `Detalle · ${h.consecutivo}`;
  }

  function closeModal() {
    modalBackdrop.classList.add('hidden');
    modalConsecutivo = null;
  }

  modalClose.addEventListener('click', closeModal);
  modalBackdrop.addEventListener('click', (e) => {
    if (e.target === modalBackdrop) closeModal();
  });

  resultBody.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    const consec = btn.dataset.consec;
    const h = histories.find(x => x.consecutivo === consec);
    if (!h) return;

    if (action === 'ver') {
      openModalForHistory(h);
      return;
    }
    if (action === 'editar') {
      showPage('nueva');
      hydrateFormFromHistory(h);
      return;
    }
    if (action === 'pdf') {
      await downloadPDFForHistory(h).catch(()=>{});
      return;
    }
    if (action === 'eliminar') {
      const ok = confirm(`¿Eliminar la historia ${h.consecutivo}?`);
      if (!ok) return;
      histories = histories.filter(x => x.consecutivo !== h.consecutivo);
      persistHistories();
      refreshDashboard();
      showPage('buscar');
      renderSearchResults();
      return;
    }
  });

  modalEditar.addEventListener('click', () => {
    const h = histories.find(x => x.consecutivo === modalConsecutivo);
    if (!h) return;
    closeModal();
    showPage('nueva');
    hydrateFormFromHistory(h);
  });

  modalDescargar.addEventListener('click', async () => {
    const h = histories.find(x => x.consecutivo === modalConsecutivo);
    if (!h) return;
    await downloadPDFForHistory(h).catch(()=>{});
  });

  modalEliminar.addEventListener('click', () => {
    const h = histories.find(x => x.consecutivo === modalConsecutivo);
    if (!h) return;
    const ok = confirm(`¿Eliminar la historia ${h.consecutivo}?`);
    if (!ok) return;
    histories = histories.filter(x => x.consecutivo !== h.consecutivo);
    persistHistories();
    closeModal();
    refreshDashboard();
    showPage('buscar');
    renderSearchResults();
  });

  // Theme Toggle Event Listener & Preferences
  const themeToggle = $('#themeToggle');
  
  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('hc_theme', theme);
    
    const icon = themeToggle.querySelector('i');
    if (theme === 'dark') {
      icon.className = 'fa-solid fa-sun';
      themeToggle.title = 'Cambiar a modo claro';
    } else {
      icon.className = 'fa-solid fa-moon';
      themeToggle.title = 'Cambiar a modo oscuro';
    }

    if (currentUser && !dashboardSection.classList.contains('hidden')) {
      refreshDashboard();
    }
  }

  themeToggle.addEventListener('click', () => {
    const current = document.documentElement.getAttribute('data-theme') || 'light';
    const next = current === 'dark' ? 'light' : 'dark';
    applyTheme(next);
  });

  // Init
  function init() {
    loadConfig();
    applyConfig();
    seedExamplesIfEmpty();

    // Theme initialization
    const savedTheme = localStorage.getItem('hc_theme');
    if (savedTheme) {
      applyTheme(savedTheme);
    } else {
      const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
      applyTheme(prefersDark ? 'dark' : 'light');
    }

    const sessionRaw = sessionStorage.getItem(SESSION_KEY);
    currentUser = null;
    if (sessionRaw) {
      try {
        const parsed = JSON.parse(sessionRaw);
        if (parsed && typeof parsed.username === 'string' && typeof parsed.nombre === 'string') {
          currentUser = parsed;
        }
      } catch {
        currentUser = null;
      }
    }

    try { closeModal(); } catch {}

    if (!currentUser) {
      loginSection.classList.remove('hidden');
      topbar.classList.add('hidden');
      dashboardSection.classList.add('hidden');
      nuevaSection.classList.add('hidden');
      buscarSection.classList.add('hidden');
      return;
    }

    loginSection.classList.add('hidden');
    topbar.classList.remove('hidden');
    auxNameEl.textContent = currentUser.nombre;

    // Restaurar visibilidad del link admin
    const navAdminLink = $('#navAdmin');
    if (navAdminLink) navAdminLink.classList.toggle('hidden', !currentUser.isAdmin);

    showPage('inicio');
    refreshDashboard();
    prepareNewForm();
  }

  $('#fechaHoraAtencion').value = getTodayLocalISODateTime();

  init();
})();

