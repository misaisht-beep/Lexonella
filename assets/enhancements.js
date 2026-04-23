(function () {
  const UI_KEY = 'lexonella_ui_settings_v2';
  const DASH_KEY = 'lexonella_dashboard_prefs_v2';
  const PROTO_KEY = 'lexonella_protocol_view_v2';

  const DEFAULT_UI = {
    theme: 'dark',
    accentColor: '#4f8ef7',
    wallpaperUrl: '',
    logoUrl: 'assets/default-logo.png',
    brandTitle: 'Lexonella',
    brandSubtitle: 'Lab Management'
  };

  const DEFAULT_DASH = {
    order: ['metrics', 'bsl', 'experiments', 'recent', 'alerts', 'tasks'],
    hidden: [],
    sizes: { metrics: 'full', bsl: 'half', experiments: 'half', recent: 'half', alerts: 'full', tasks: 'full' },
    metricCards: ['activeProjects', 'totalSamples', 'samplesThisMonth', 'totalIsolates']
  };

  const WIDGET_LABELS = {
    metrics: 'Métricas principais',
    bsl: 'Distribuição BSL',
    experiments: 'Status de experimentos',
    recent: 'Atividade recente',
    alerts: 'Alertas BSL alto',
    tasks: 'Tarefas do laboratório'
  };

  const METRIC_LABELS = {
    activeProjects: 'Projetos ativos',
    totalSamples: 'Total de samples',
    samplesThisMonth: 'Samples no mês',
    uniqueSubjects: 'Subjects únicos',
    totalIsolates: 'Total de isolates',
    highBsl: 'BSL-3/4',
    totalExperiments: 'Experimentos',
    pendingExperiments: 'Experimentos ativos',
    totalProtocols: 'Protocolos'
  };

  const protocolState = {
    categories: [],
    protocols: [],
    selectedCategoryId: 'all',
    selectedProtocolId: null,
    search: '',
    docs: new Map(),
    modalMode: null,
    modalRecordId: null
  };

  let ui = load(UI_KEY, DEFAULT_UI);
  let dash = mergeDash(load(DASH_KEY, DEFAULT_DASH));
  const protoView = load(PROTO_KEY, { selectedCategoryId: 'all', selectedProtocolId: null });
  protocolState.selectedCategoryId = protoView.selectedCategoryId || 'all';
  protocolState.selectedProtocolId = protoView.selectedProtocolId || null;

  const originalShowPanel = window.showPanel;
  const originalFilterTable = window.filterTable;
  const originalRenderDashboard = window.renderDashboard;
  let dragWidgetId = null;

  function load(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? Object.assign({}, fallback, JSON.parse(raw)) : JSON.parse(JSON.stringify(fallback));
    } catch {
      return JSON.parse(JSON.stringify(fallback));
    }
  }

  function mergeDash(value) {
    const next = Object.assign({}, DEFAULT_DASH, value || {});
    next.hidden = Array.isArray(next.hidden) ? next.hidden : [];
    next.order = Array.isArray(next.order) ? next.order : DEFAULT_DASH.order.slice();
    next.sizes = Object.assign({}, DEFAULT_DASH.sizes, next.sizes || {});
    return next;
  }

  function save(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  async function requestJson(url, options) {
    const response = await fetch(url, options);
    if (!response.ok) throw new Error(await response.text().catch(() => response.statusText));
    return response.json();
  }

  function escapeHtml(value) {
    return String(value || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function applyUi() {
    document.body.dataset.theme = ui.theme || 'dark';
    document.documentElement.style.setProperty('--accent-primary', ui.accentColor || DEFAULT_UI.accentColor);
    document.documentElement.style.setProperty('--color-accent', ui.accentColor || DEFAULT_UI.accentColor);
    document.documentElement.style.setProperty('--wallpaper-image', ui.wallpaperUrl ? `url("${ui.wallpaperUrl}")` : 'none');
    document.body.classList.toggle('has-wallpaper', !!ui.wallpaperUrl);
    renderBranding();
    save(UI_KEY, ui);
    save(DASH_KEY, dash);
    customizeMetricSection();
  }

  function renderBranding() {
    const container = document.querySelector('.logo');
    if (!container) return;
    const title = escapeHtml(ui.brandTitle || DEFAULT_UI.brandTitle);
    const subtitle = escapeHtml(ui.brandSubtitle || DEFAULT_UI.brandSubtitle);
    const logoUrl = ui.logoUrl || DEFAULT_UI.logoUrl;
    container.innerHTML = `
      <div class="sidebar-brand-row">
        <div class="brand-logo-slot"></div>
        <div>
          <div class="logo-title">${title}</div>
          <div class="logo-sub">${subtitle}</div>
        </div>
      </div>
    `;
    const slot = container.querySelector('.brand-logo-slot');
    const fallback = document.createElement('div');
    fallback.className = 'brand-logo-img brand-logo-fallback';
    fallback.textContent = '🧬';
    if (!logoUrl) {
      slot.appendChild(fallback);
      return;
    }
    const img = document.createElement('img');
    img.className = 'brand-logo-img';
    img.alt = 'Lab logo';
    img.src = logoUrl;
    img.addEventListener('error', () => {
      if (logoUrl === DEFAULT_UI.logoUrl) {
        slot.innerHTML = '';
        slot.appendChild(fallback);
        return;
      }
      ui.logoUrl = DEFAULT_UI.logoUrl;
      save(UI_KEY, ui);
      renderBranding();
    }, { once: true });
    slot.appendChild(img);
  }

  function widgetIdFromTitle(title) {
    const t = String(title || '').replace(/^⚠\s*/, '').trim().toLowerCase();
    if (t.includes('key metrics')) return 'metrics';
    if (t.includes('bsl distribution')) return 'bsl';
    if (t.includes('experiment status')) return 'experiments';
    if (t.includes('recent activity')) return 'recent';
    if (t.includes('high bsl alerts')) return 'alerts';
    if (t.includes('lab tasks')) return 'tasks';
    return t.replace(/\s+/g, '-');
  }

  function enhanceDashboard() {
    const grid = document.querySelector('.dashboard-grid');
    if (!grid) return;
    const sections = [...grid.querySelectorAll('.dashboard-section')];
    if (!sections.length) return;

    sections.forEach((section) => {
      const title = section.querySelector('.dashboard-section-title')?.textContent || '';
      const id = widgetIdFromTitle(title);
      section.dataset.widgetId = id;
      section.draggable = true;
      section.addEventListener('dragstart', onDragStart);
      section.addEventListener('dragover', onDragOver);
      section.addEventListener('drop', onDrop);
      section.addEventListener('dragend', onDragEnd);
      if (!section.querySelector('.dashboard-widget-actions')) {
        const header = section.querySelector('.dashboard-section-header');
        if (header) {
          const actions = document.createElement('div');
          actions.className = 'dashboard-widget-actions';
          actions.innerHTML = `
            <button type="button" class="dashboard-widget-btn" data-widget-size="${id}">↔ tamanho</button>
            <button type="button" class="dashboard-widget-btn" data-widget-hide="${id}">ocultar</button>
          `;
          header.appendChild(actions);
        }
      }
      if (!dash.order.includes(id)) dash.order.push(id);
    });

    const byId = new Map(sections.map((el) => [el.dataset.widgetId, el]));
    dash.order.forEach((id) => {
      const el = byId.get(id);
      if (el) grid.appendChild(el);
    });
    byId.forEach((el, id) => {
      el.classList.toggle('is-hidden', dash.hidden.includes(id));
      el.classList.toggle('dash-span-full', (dash.sizes[id] || 'half') === 'full');
    });
    save(DASH_KEY, dash);
  }

  function onDragStart(event) {
    dragWidgetId = event.currentTarget.dataset.widgetId;
    event.currentTarget.classList.add('dragging');
  }
  function onDragOver(event) { event.preventDefault(); }
  function onDrop(event) {
    event.preventDefault();
    const target = event.currentTarget;
    const source = document.querySelector(`.dashboard-section[data-widget-id="${dragWidgetId}"]`);
    if (!source || source === target) return;
    const rect = target.getBoundingClientRect();
    const after = event.clientY > rect.top + rect.height / 2;
    target.parentElement.insertBefore(source, after ? target.nextSibling : target);
    dash.order = [...document.querySelectorAll('.dashboard-grid .dashboard-section')].map((el) => el.dataset.widgetId);
    save(DASH_KEY, dash);
  }
  function onDragEnd(event) {
    event.currentTarget.classList.remove('dragging');
    dragWidgetId = null;
  }

  function toggleWidgetSize(id) {
    dash.sizes[id] = dash.sizes[id] === 'full' ? 'half' : 'full';
    enhanceDashboard();
  }

  function hideWidget(id) {
    if (!dash.hidden.includes(id)) dash.hidden.push(id);
    enhanceDashboard();
    renderWidgetChooser();
  }


  function computeMetricValues() {
    const now = new Date();
    const month = now.getMonth();
    const year = now.getFullYear();
    const samplesThisMonth = (window.samplesData || []).filter((sample) => {
      try {
        const d = new Date(sample.collected_at || sample.created_at);
        return d.getMonth() === month && d.getFullYear() === year;
      } catch {
        return false;
      }
    }).length;
    const uniqueSubjects = new Set((window.samplesData || []).map((s) => s.subject_id).filter(Boolean)).size;
    const highBsl = (window.isolatesData || []).filter((i) => /[34]/.test(i.biosafety_level || '')).length;
    const pendingExperiments = (window.experimentsData || []).filter((exp) => {
      const status = String(exp.status || '').toLowerCase();
      return ['registered', 'pending', 'progress', 'in_progress', 'uploaded'].includes(status);
    }).length;
    return {
      activeProjects: (window.projectsData || []).length,
      totalSamples: (window.samplesData || []).length,
      samplesThisMonth,
      uniqueSubjects,
      totalIsolates: (window.isolatesData || []).length,
      highBsl,
      totalExperiments: (window.experimentsData || []).length,
      pendingExperiments,
      totalProtocols: (protocolState.protocols || []).length
    };
  }

  function renderMetricChooser() {
    const chooser = document.getElementById('metric-chooser');
    if (!chooser) return;
    const selected = Array.isArray(dash.metricCards) && dash.metricCards.length ? dash.metricCards : DEFAULT_DASH.metricCards;
    chooser.innerHTML = Object.entries(METRIC_LABELS).map(([id, label]) => `
      <label><input type="checkbox" data-metric-id="${id}" ${selected.includes(id) ? 'checked' : ''} /><span>${label}</span></label>
    `).join('');
  }

  function customizeMetricSection() {
    const metricsSection = document.querySelector('.dashboard-section[data-widget-id="metrics"]');
    const metricsWrap = metricsSection?.querySelector('.dashboard-metrics');
    if (!metricsWrap) return;
    const values = computeMetricValues();
    const selected = Array.isArray(dash.metricCards) && dash.metricCards.length ? dash.metricCards : DEFAULT_DASH.metricCards;
    metricsWrap.innerHTML = selected.slice(0, 6).map((id) => `
      <div class="dashboard-metric">
        <div class="dashboard-metric-value">${values[id] ?? 0}</div>
        <div class="dashboard-metric-label">${escapeHtml(METRIC_LABELS[id] || id)}</div>
      </div>
    `).join('');
  }


  function injectSettingsUi() {
    const topbarActions = document.querySelector('.topbar-actions');
    if (topbarActions && !document.getElementById('settings-trigger-btn')) {
      const btn = document.createElement('button');
      btn.id = 'settings-trigger-btn';
      btn.className = 'settings-trigger-btn';
      btn.type = 'button';
      btn.title = 'Personalizar interface';
      btn.textContent = '⚙';
      topbarActions.insertBefore(btn, topbarActions.firstChild);
    }
    if (document.getElementById('ui-customizer-backdrop')) return;
    const backdrop = document.createElement('div');
    backdrop.id = 'ui-customizer-backdrop';
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `
      <div class="modal settings-modal">
        <div class="modal-title">Personalizar interface</div>
        <div class="settings-grid">
          <div class="settings-column">
            <div class="settings-section">
              <h4>Aparência</h4>
              <div class="form-group"><label class="form-label">Tema</label>
                <select id="ui-theme-select" class="form-input">
                  <option value="dark">Dark</option>
                  <option value="light">Light</option>
                  <option value="ocean">Ocean</option>
                  <option value="warm">Warm</option>
                </select>
              </div>
              <div class="form-group"><label class="form-label">Cor de destaque</label><input id="ui-accent-color" type="color" class="form-input" /></div>
              <div class="form-group"><label class="form-label">Wallpaper URL</label><input id="ui-wallpaper-url" type="text" class="form-input" placeholder="https://..." /></div>
              <div class="form-group"><label class="form-label">Enviar wallpaper</label><input id="ui-wallpaper-file" type="file" class="form-input" accept="image/*" /></div>
            </div>
            <div class="settings-section">
              <h4>Branding</h4>
              <div class="form-group"><label class="form-label">Título</label><input id="ui-brand-title" type="text" class="form-input" maxlength="40" /></div>
              <div class="form-group"><label class="form-label">Subtítulo</label><input id="ui-brand-subtitle" type="text" class="form-input" maxlength="60" /></div>
              <div class="form-group"><label class="form-label">Logo URL</label><input id="ui-logo-url" type="text" class="form-input" placeholder="https://..." /></div>
              <div class="form-group"><label class="form-label">Enviar logo</label><input id="ui-logo-file" type="file" class="form-input" accept="image/*" /></div>
              <div class="settings-preview" id="ui-brand-preview"></div>
            </div>
          </div>
          <div class="settings-column">
            <div class="settings-section">
              <h4>Widgets iniciais da dashboard</h4>
              <div class="widget-chooser" id="widget-chooser"></div>
              <div class="protocol-helper-text">Arraste os cards da dashboard para reordenar. Use o botão “tamanho” em cada card para expandir ou reduzir.</div>
            </div>
            <div class="settings-section">
              <h4>Métricas da dashboard</h4>
              <div class="widget-chooser" id="metric-chooser"></div>
              <div class="protocol-helper-text">Escolha quais métricas serão mostradas no card principal.</div>
            </div>
            <div class="settings-section">
              <h4>Persistência</h4>
              <div class="protocol-helper-text">As preferências são salvas localmente. Se a rota <code>/ui-settings</code> estiver ativa, elas também serão sincronizadas no backend.</div>
            </div>
          </div>
        </div>
        <div class="modal-actions">
          <button class="btn" id="ui-customizer-reset">Resetar</button>
          <button class="btn" id="ui-customizer-cancel">Cancelar</button>
          <button class="btn btn-primary" id="ui-customizer-save">Salvar</button>
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);
  }

  let modalPreviewState = null;

  function renderWidgetChooser() {
    const chooser = document.getElementById('widget-chooser');
    if (!chooser) return;
    chooser.innerHTML = Object.entries(WIDGET_LABELS).map(([id, label]) => `
      <label><input type="checkbox" data-widget-id="${id}" ${dash.hidden.includes(id) ? '' : 'checked'} /><span>${label}</span></label>
    `).join('');
  }

  function openSettingsModal() {
    modalPreviewState = {
      theme: ui.theme || DEFAULT_UI.theme,
      accentColor: ui.accentColor || DEFAULT_UI.accentColor,
      wallpaperUrl: ui.wallpaperUrl || '',
      logoUrl: ui.logoUrl || DEFAULT_UI.logoUrl
    };
    document.getElementById('ui-theme-select').value = ui.theme || DEFAULT_UI.theme;
    document.getElementById('ui-accent-color').value = ui.accentColor || DEFAULT_UI.accentColor;
    document.getElementById('ui-wallpaper-url').value = ui.wallpaperUrl || '';
    document.getElementById('ui-logo-url').value = ui.logoUrl === DEFAULT_UI.logoUrl ? '' : (ui.logoUrl || '');
    document.getElementById('ui-brand-title').value = ui.brandTitle || DEFAULT_UI.brandTitle;
    document.getElementById('ui-brand-subtitle').value = ui.brandSubtitle || DEFAULT_UI.brandSubtitle;
    document.getElementById('ui-logo-file').value = '';
    document.getElementById('ui-wallpaper-file').value = '';
    renderWidgetChooser();
    renderMetricChooser();
    updateBrandPreview();
    previewWallpaperFromInputs();
    document.getElementById('ui-customizer-backdrop').classList.add('open');
  }

  function closeSettingsModal(restorePreview = true) {
    document.getElementById('ui-customizer-backdrop')?.classList.remove('open');
    if (restorePreview && modalPreviewState) {
      document.body.dataset.theme = modalPreviewState.theme || DEFAULT_UI.theme;
      document.documentElement.style.setProperty('--accent-primary', modalPreviewState.accentColor || DEFAULT_UI.accentColor);
      document.documentElement.style.setProperty('--color-accent', modalPreviewState.accentColor || DEFAULT_UI.accentColor);
      document.documentElement.style.setProperty('--wallpaper-image', modalPreviewState.wallpaperUrl ? `url("${modalPreviewState.wallpaperUrl}")` : 'none');
      document.body.classList.toggle('has-wallpaper', !!modalPreviewState.wallpaperUrl);
    }
    modalPreviewState = null;
  }


  async function updateBrandPreview() {
    const preview = document.getElementById('ui-brand-preview');
    if (!preview) return;
    const file = document.getElementById('ui-logo-file')?.files?.[0];
    const typedUrl = document.getElementById('ui-logo-url').value.trim();
    let logo = typedUrl || ui.logoUrl || DEFAULT_UI.logoUrl;
    if (file) {
      try {
        logo = await fileToDataUrl(file);
      } catch {}
    }
    const safeTitle = escapeHtml(document.getElementById('ui-brand-title').value || DEFAULT_UI.brandTitle);
    const safeSubtitle = escapeHtml(document.getElementById('ui-brand-subtitle').value || DEFAULT_UI.brandSubtitle);
    preview.innerHTML = `
      <img src="${logo}" alt="preview" />
      <div>
        <div class="logo-title">${safeTitle}</div>
        <div class="logo-sub">${safeSubtitle}</div>
      </div>
    `;
    const img = preview.querySelector('img');
    img?.addEventListener('error', () => {
      img.replaceWith(Object.assign(document.createElement('div'), {
        className: 'brand-logo-img brand-logo-fallback',
        textContent: '🧬'
      }));
    }, { once: true });
  }

  async function previewWallpaperFromInputs() {
    const file = document.getElementById('ui-wallpaper-file')?.files?.[0];
    const typedUrl = document.getElementById('ui-wallpaper-url')?.value.trim() || '';
    let previewUrl = typedUrl;
    if (file) {
      try {
        previewUrl = await fileToDataUrl(file);
      } catch {}
    }
    document.documentElement.style.setProperty('--wallpaper-image', previewUrl ? `url("${previewUrl}")` : 'none');
    document.body.classList.toggle('has-wallpaper', !!previewUrl);
  }

  function fileToDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  async function uploadUiAsset(kind, file) {
    const form = new FormData();
    form.append('file', file);
    try {
      const data = await requestJson(`${API_BASE}/ui-settings/assets/${kind}`, { method: 'POST', body: form });
      return data.assetUrl;
    } catch {
      return fileToDataUrl(file);
    }
  }

  async function saveSettingsModal() {
    const logoFile = document.getElementById('ui-logo-file').files[0];
    const wallpaperFile = document.getElementById('ui-wallpaper-file').files[0];
    ui = {
      theme: document.getElementById('ui-theme-select').value,
      accentColor: document.getElementById('ui-accent-color').value,
      wallpaperUrl: document.getElementById('ui-wallpaper-url').value.trim(),
      logoUrl: document.getElementById('ui-logo-url').value.trim() || DEFAULT_UI.logoUrl,
      brandTitle: document.getElementById('ui-brand-title').value.trim() || DEFAULT_UI.brandTitle,
      brandSubtitle: document.getElementById('ui-brand-subtitle').value.trim() || DEFAULT_UI.brandSubtitle
    };
    if (logoFile) ui.logoUrl = await uploadUiAsset('logo', logoFile);
    if (wallpaperFile) ui.wallpaperUrl = await uploadUiAsset('wallpaper', wallpaperFile);

    const hidden = [];
    document.querySelectorAll('#widget-chooser input[type="checkbox"]').forEach((input) => {
      if (!input.checked) hidden.push(input.dataset.widgetId);
    });
    dash.hidden = hidden;
    dash.metricCards = [...document.querySelectorAll('#metric-chooser input[type="checkbox"]:checked')].map((input) => input.dataset.metricId);
    if (!dash.metricCards.length) dash.metricCards = DEFAULT_DASH.metricCards.slice();
    applyUi();
    closeSettingsModal(false);
    try {
      await fetch(`${API_BASE}/ui-settings/`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...ui, dashboardPrefs: dash })
      });
    } catch {}
    if (currentPanel === 'dashboard') {
      originalShowPanel('dashboard');
      setTimeout(enhanceDashboard, 40);
    }
    showToast('Personalização salva com sucesso!');
  }

  function resetSettings() {
    ui = JSON.parse(JSON.stringify(DEFAULT_UI));
    dash = JSON.parse(JSON.stringify(DEFAULT_DASH));
    applyUi();
    document.getElementById('ui-theme-select').value = ui.theme;
    document.getElementById('ui-accent-color').value = ui.accentColor;
    document.getElementById('ui-wallpaper-url').value = ui.wallpaperUrl;
    document.getElementById('ui-logo-url').value = '';
    document.getElementById('ui-brand-title').value = ui.brandTitle;
    document.getElementById('ui-brand-subtitle').value = ui.brandSubtitle;
    document.getElementById('ui-logo-file').value = '';
    document.getElementById('ui-wallpaper-file').value = '';
    renderWidgetChooser();
    renderMetricChooser();
    updateBrandPreview();
    previewWallpaperFromInputs();
  }

  async function syncServerUi() {
    try {
      const data = await requestJson(`${API_BASE}/ui-settings/`);
      ui = Object.assign({}, DEFAULT_UI, ui, {
        theme: data.theme ?? ui.theme,
        accentColor: data.accent_color ?? data.accentColor ?? ui.accentColor,
        wallpaperUrl: data.wallpaper_url ?? data.wallpaperUrl ?? ui.wallpaperUrl,
        logoUrl: data.logo_url ?? data.logoUrl ?? ui.logoUrl,
        brandTitle: data.brand_title ?? data.brandTitle ?? ui.brandTitle,
        brandSubtitle: data.brand_subtitle ?? data.brandSubtitle ?? ui.brandSubtitle
      });
      if (data.dashboard_prefs || data.dashboardPrefs) {
        dash = mergeDash(data.dashboard_prefs || data.dashboardPrefs);
      }
    } catch {}
  }

  function buildProtocolPanel() {
    const panel = document.getElementById('panel-protocols');
    if (!panel || panel.dataset.enhanced === 'true') return;
    panel.dataset.enhanced = 'true';
    panel.innerHTML = `
      <div class="section">
        <div class="section-head">
          <div class="section-title">Protocol Workspace</div>
          <div class="protocol-toolbar">
            <button class="protocol-toolbar-btn" type="button" id="protocol-new-category-btn">+ Categoria</button>
            <button class="protocol-toolbar-btn" type="button" id="protocol-refresh-btn">Atualizar</button>
          </div>
        </div>
        <div class="protocol-workspace">
          <div class="protocol-sidebar">
            <div class="protocol-sidebar-head"><strong>Categorias</strong><small id="protocol-category-count">0</small></div>
            <div class="protocol-category-tree" id="protocol-category-tree"></div>
          </div>
          <div class="protocol-main">
            <div class="protocol-main-head">
              <div>
                <div class="section-title" id="protocol-current-title">Todos os protocolos</div>
                <div class="protocol-helper-text" id="protocol-current-subtitle">Use categorias como pastas lógicas para POPs e procedimentos.</div>
              </div>
              <div class="protocol-toolbar"><button class="protocol-toolbar-btn" type="button" id="protocol-new-item-btn">+ Protocolo</button></div>
            </div>
            <div class="protocol-content-grid">
              <div class="protocol-table-wrap table-container">
                <table>
                  <thead>
                    <tr><th>Nome</th><th>Categoria</th><th>Versão</th><th>Docs</th><th>Atualizado</th><th>Ações</th></tr>
                  </thead>
                  <tbody id="protocols-tbody-enhanced"></tbody>
                </table>
              </div>
              <div class="protocol-documents-card">
                <div class="protocol-documents-head">
                  <div>
                    <strong id="protocol-documents-title">Documentos do protocolo</strong>
                    <div class="protocol-helper-text" id="protocol-documents-subtitle">Selecione um protocolo para visualizar anexos.</div>
                  </div>
                  <div class="protocol-toolbar"><button class="protocol-toolbar-btn" type="button" id="protocol-upload-btn" disabled>Upload de arquivo</button></div>
                </div>
                <input type="file" class="protocol-file-input" id="protocol-file-input" />
                <div class="protocol-documents-list" id="protocol-documents-list"><div class="protocol-empty">Nenhum protocolo selecionado.</div></div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function catName(id) {
    if (!id) return 'Sem categoria';
    return protocolState.categories.find((c) => c.id === id)?.name || 'Sem categoria';
  }

  async function fetchCategories() {
    try { protocolState.categories = await requestJson(`${API_BASE}/protocols/categories`); }
    catch { protocolState.categories = []; }
  }

  async function fetchProtocols() {
    const params = new URLSearchParams();
    if (protocolState.selectedCategoryId !== 'all') params.set('category_id', protocolState.selectedCategoryId);
    if (protocolState.search) params.set('search', protocolState.search);
    try { protocolState.protocols = await requestJson(`${API_BASE}/protocols/?${params.toString()}`); }
    catch { protocolState.protocols = []; }
  }

  async function fetchDocs(protocolId) {
    if (!protocolId) return [];
    if (protocolState.docs.has(protocolId)) return protocolState.docs.get(protocolId);
    try {
      const docs = await requestJson(`${API_BASE}/protocols/${protocolId}/documents`);
      protocolState.docs.set(protocolId, docs);
      return docs;
    } catch {
      protocolState.docs.set(protocolId, []);
      return [];
    }
  }

  function rootCategories() {
    return protocolState.categories.filter((c) => !c.parent_id).sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0) || a.name.localeCompare(b.name));
  }

  function childCategories(parentId) {
    return protocolState.categories.filter((c) => c.parent_id === parentId).sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0) || a.name.localeCompare(b.name));
  }

  function renderCategoryTree() {
    const tree = document.getElementById('protocol-category-tree');
    if (!tree) return;
    document.getElementById('protocol-category-count').textContent = String(protocolState.categories.length);
    function node(cat, depth) {
      return `
        <div>
          <div class="protocol-category-item ${protocolState.selectedCategoryId === cat.id ? 'active' : ''}" style="margin-left:${depth * 14}px;">
            <button type="button" data-protocol-category="${cat.id}">📁 ${escapeHtml(cat.name)}</button>
            <small>${protocolState.protocols.filter((p) => p.category_id === cat.id).length}</small>
          </div>
          ${childCategories(cat.id).map((child) => node(child, depth + 1)).join('')}
        </div>
      `;
    }
    tree.innerHTML = `
      <div class="protocol-category-item ${protocolState.selectedCategoryId === 'all' ? 'active' : ''}">
        <button type="button" data-protocol-category="all">📚 Todos</button>
        <small>${protocolState.protocols.length}</small>
      </div>
      ${rootCategories().map((cat) => node(cat, 0)).join('') || '<div class="protocol-empty">Nenhuma categoria cadastrada.</div>'}
    `;
    document.getElementById('protocol-current-title').textContent = protocolState.selectedCategoryId === 'all' ? 'Todos os protocolos' : catName(protocolState.selectedCategoryId);
  }

  async function renderDocuments(protocol) {
    const title = document.getElementById('protocol-documents-title');
    const sub = document.getElementById('protocol-documents-subtitle');
    const list = document.getElementById('protocol-documents-list');
    const uploadBtn = document.getElementById('protocol-upload-btn');
    if (!title || !sub || !list || !uploadBtn) return;
    if (!protocol) {
      title.textContent = 'Documentos do protocolo';
      sub.textContent = 'Selecione um protocolo para visualizar anexos.';
      list.innerHTML = '<div class="protocol-empty">Nenhum protocolo selecionado.</div>';
      uploadBtn.disabled = true;
      return;
    }
    uploadBtn.disabled = false;
    uploadBtn.dataset.protocolId = protocol.id;
    title.textContent = `Documentos • ${protocol.name}`;
    sub.textContent = `Categoria: ${catName(protocol.category_id)} • versão ${protocol.version || 'v1.0'}`;
    const docs = await fetchDocs(protocol.id);
    if (!docs.length) {
      list.innerHTML = '<div class="protocol-empty">Nenhum documento anexado ainda.</div>';
      return;
    }
    list.innerHTML = docs.map((doc) => `
      <div class="protocol-doc-item">
        <div class="protocol-doc-meta">
          <strong>${escapeHtml(doc.original_filename || doc.filename || 'Documento')}</strong>
          <small>${escapeHtml(doc.description || 'Sem descrição')} • ${doc.file_size ? Math.round(doc.file_size / 1024) + ' KB' : 'tamanho desconhecido'}</small>
        </div>
        <div class="protocol-action-row">
          <a class="protocol-action-btn" href="${API_BASE}/protocols/documents/${doc.id}/download" target="_blank" rel="noopener noreferrer">Baixar</a>
          <button class="protocol-action-btn" type="button" data-protocol-doc-delete="${doc.id}" data-protocol-id="${protocol.id}">Excluir</button>
        </div>
      </div>
    `).join('');
  }

  function renderProtocolTable() {
    const tbody = document.getElementById('protocols-tbody-enhanced');
    if (!tbody) return;
    const rows = protocolState.protocols.filter((item) => {
      if (protocolState.selectedCategoryId !== 'all' && item.category_id !== protocolState.selectedCategoryId) return false;
      if (protocolState.search) {
        const text = `${item.name} ${item.description || ''} ${item.version || ''} ${catName(item.category_id)}`.toLowerCase();
        if (!text.includes(protocolState.search)) return false;
      }
      return true;
    });
    if (!rows.length) {
      tbody.innerHTML = '<tr class="empty-row"><td colspan="6">Nenhum protocolo encontrado.</td></tr>';
      renderDocuments(null);
      return;
    }
    tbody.innerHTML = rows.map((item) => `
      <tr class="${protocolState.selectedProtocolId === item.id ? 'protocol-row-selected' : ''}" data-protocol-row="${item.id}">
        <td><div><strong>${escapeHtml(item.name)}</strong></div><div class="protocol-helper-text">${escapeHtml(item.description || 'Sem descrição')}</div></td>
        <td>${escapeHtml(catName(item.category_id))}</td>
        <td><span class="badge badge-archived">${escapeHtml(item.version || 'v1.0')}</span></td>
        <td>${item.document_count || 0}</td>
        <td>${formatDate(item.last_updated || item.updated_at || item.created_at)}</td>
        <td><div class="protocol-action-row"><button class="protocol-action-btn" type="button" data-protocol-edit="${item.id}">Editar</button><button class="protocol-action-btn" type="button" data-protocol-upload="${item.id}">Upload</button><button class="protocol-action-btn" type="button" data-protocol-delete="${item.id}">Excluir</button></div></td>
      </tr>
    `).join('');
    const selected = rows.find((item) => item.id === protocolState.selectedProtocolId) || rows[0];
    protocolState.selectedProtocolId = selected?.id || null;
    protoView.selectedProtocolId = protocolState.selectedProtocolId;
    save(PROTO_KEY, protoView);
    renderDocuments(selected || null);
  }

  async function refreshProtocols() {
    await fetchCategories();
    await fetchProtocols();
    renderCategoryTree();
    renderProtocolTable();
  }

  function openProtocolModal(mode, recordId = null) {
    protocolState.modalMode = mode;
    protocolState.modalRecordId = recordId;
    const modal = document.getElementById('modal-backdrop');
    const title = document.getElementById('modal-title');
    const body = document.getElementById('modal-body');
    if (!modal || !title || !body) return;
    const protocol = protocolState.protocols.find((item) => item.id === recordId);
    if (mode === 'category-create') {
      title.textContent = 'Nova categoria de protocolos';
      body.innerHTML = `
        <div class="form-group"><label class="form-label">Nome da categoria</label><input id="protocol-category-name" class="form-input" type="text" placeholder="Ex.: PCR, Cultura, Qualidade" /></div>
        <div class="form-group"><label class="form-label">Categoria pai</label><select id="protocol-category-parent" class="form-input"><option value="">Sem categoria pai</option>${protocolState.categories.map((cat) => `<option value="${cat.id}" ${protocolState.selectedCategoryId === cat.id ? 'selected' : ''}>${escapeHtml(cat.name)}</option>`).join('')}</select></div>
        <div class="form-group"><label class="form-label">Descrição</label><textarea id="protocol-category-description" class="form-input" placeholder="Descreva o uso desta pasta lógica"></textarea></div>
      `;
    } else {
      title.textContent = mode === 'protocol-edit' ? 'Editar protocolo' : 'Novo protocolo';
      const selectedCat = protocol?.category_id || (protocolState.selectedCategoryId !== 'all' ? protocolState.selectedCategoryId : '');
      body.innerHTML = `
        <div class="form-group"><label class="form-label">Nome do protocolo</label><input id="protocol-name" class="form-input" type="text" value="${escapeHtml(protocol?.name || '')}" placeholder="Ex.: Extração de DNA em swab" /></div>
        <div class="form-row">
          <div class="form-group"><label class="form-label">Categoria</label><select id="protocol-category-id" class="form-input"><option value="">Sem categoria</option>${protocolState.categories.map((cat) => `<option value="${cat.id}" ${selectedCat === cat.id ? 'selected' : ''}>${escapeHtml(cat.name)}</option>`).join('')}</select></div>
          <div class="form-group"><label class="form-label">Versão</label><input id="protocol-version" class="form-input" type="text" value="${escapeHtml(protocol?.version || 'v1.0')}" /></div>
        </div>
        <div class="form-group"><label class="form-label">Descrição</label><textarea id="protocol-description" class="form-input" placeholder="Resumo, escopo, observações">${escapeHtml(protocol?.description || '')}</textarea></div>
      `;
    }
    modal.classList.add('open');
  }

  async function saveProtocolModal() {
    if (currentPanel !== 'protocols') return;
    const mode = protocolState.modalMode;
    if (!mode) return;
    if (mode === 'category-create') {
      const payload = {
        name: document.getElementById('protocol-category-name').value.trim(),
        parent_id: document.getElementById('protocol-category-parent').value || null,
        description: document.getElementById('protocol-category-description').value.trim() || null
      };
      if (!payload.name) return showToast('Informe o nome da categoria', 'error');
      await fetch(`${API_BASE}/protocols/categories`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      closeModal();
      await refreshProtocols();
      return showToast('Categoria criada com sucesso!');
    }
    const payload = {
      name: document.getElementById('protocol-name').value.trim(),
      category_id: document.getElementById('protocol-category-id').value || null,
      version: document.getElementById('protocol-version').value.trim() || 'v1.0',
      description: document.getElementById('protocol-description').value.trim() || null
    };
    if (!payload.name) return showToast('Informe o nome do protocolo', 'error');
    const method = mode === 'protocol-edit' ? 'PUT' : 'POST';
    const url = mode === 'protocol-edit' ? `${API_BASE}/protocols/${protocolState.modalRecordId}` : `${API_BASE}/protocols/`;
    await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    closeModal();
    protocolState.docs.clear();
    await refreshProtocols();
    showToast(mode === 'protocol-edit' ? 'Protocolo atualizado!' : 'Protocolo criado com sucesso!');
  }

  async function deleteProtocol(id) {
    if (!confirm('Excluir este protocolo e seus documentos?')) return;
    await fetch(`${API_BASE}/protocols/${id}`, { method: 'DELETE' });
    protocolState.docs.delete(id);
    if (protocolState.selectedProtocolId === id) protocolState.selectedProtocolId = null;
    await refreshProtocols();
    showToast('Protocolo removido.');
  }

  async function deleteDocument(docId, protocolId) {
    if (!confirm('Excluir este documento?')) return;
    await fetch(`${API_BASE}/protocols/documents/${docId}`, { method: 'DELETE' });
    protocolState.docs.delete(protocolId);
    await renderDocuments(protocolState.protocols.find((item) => item.id === protocolId));
    showToast('Documento removido.');
  }

  function bindEvents() {
    document.getElementById('settings-trigger-btn')?.addEventListener('click', openSettingsModal);
    document.getElementById('ui-customizer-cancel')?.addEventListener('click', closeSettingsModal);
    document.getElementById('ui-customizer-save')?.addEventListener('click', saveSettingsModal);
    document.getElementById('ui-customizer-reset')?.addEventListener('click', resetSettings);
    document.getElementById('ui-customizer-backdrop')?.addEventListener('click', (e) => { if (e.target === e.currentTarget) closeSettingsModal(); });
    document.getElementById('ui-logo-url')?.addEventListener('input', updateBrandPreview);
    document.getElementById('ui-logo-file')?.addEventListener('change', updateBrandPreview);
    document.getElementById('ui-brand-title')?.addEventListener('input', updateBrandPreview);
    document.getElementById('ui-brand-subtitle')?.addEventListener('input', updateBrandPreview);
    document.getElementById('ui-wallpaper-url')?.addEventListener('input', previewWallpaperFromInputs);
    document.getElementById('ui-wallpaper-file')?.addEventListener('change', previewWallpaperFromInputs);
    document.getElementById('ui-theme-select')?.addEventListener('change', (e) => { document.body.dataset.theme = e.target.value; });
    document.getElementById('ui-accent-color')?.addEventListener('input', (e) => {
      document.documentElement.style.setProperty('--accent-primary', e.target.value);
      document.documentElement.style.setProperty('--color-accent', e.target.value);
    });

    const addBtn = document.getElementById('add-btn');
    if (addBtn) {
      addBtn.addEventListener('click', (event) => {
        if (currentPanel === 'protocols') {
          event.preventDefault();
          event.stopImmediatePropagation();
          openProtocolModal('protocol-create');
        }
      }, true);
    }

    const searchBox = document.getElementById('search-box');
    if (searchBox) {
      searchBox.addEventListener('input', () => {
        if (currentPanel === 'protocols') {
          protocolState.search = searchBox.value.trim().toLowerCase();
          renderProtocolTable();
        }
      });
    }

    document.addEventListener('click', async (event) => {
      const sizeBtn = event.target.closest('[data-widget-size]');
      if (sizeBtn) return toggleWidgetSize(sizeBtn.dataset.widgetSize);
      const hideBtn = event.target.closest('[data-widget-hide]');
      if (hideBtn) return hideWidget(hideBtn.dataset.widgetHide);
      if (event.target.closest('#protocol-new-category-btn')) return openProtocolModal('category-create');
      if (event.target.closest('#protocol-new-item-btn')) return openProtocolModal('protocol-create');
      if (event.target.closest('#protocol-refresh-btn')) return refreshProtocols();
      const catBtn = event.target.closest('[data-protocol-category]');
      if (catBtn) {
        protocolState.selectedCategoryId = catBtn.dataset.protocolCategory;
        protoView.selectedCategoryId = protocolState.selectedCategoryId;
        save(PROTO_KEY, protoView);
        await fetchProtocols();
        renderCategoryTree();
        return renderProtocolTable();
      }
      const row = event.target.closest('[data-protocol-row]');
      if (row) {
        protocolState.selectedProtocolId = row.dataset.protocolRow;
        protoView.selectedProtocolId = protocolState.selectedProtocolId;
        save(PROTO_KEY, protoView);
        return renderProtocolTable();
      }
      const editBtn = event.target.closest('[data-protocol-edit]');
      if (editBtn) return openProtocolModal('protocol-edit', editBtn.dataset.protocolEdit);
      const uploadBtn = event.target.closest('[data-protocol-upload]');
      if (uploadBtn) {
        const fileInput = document.getElementById('protocol-file-input');
        fileInput.dataset.protocolId = uploadBtn.dataset.protocolUpload;
        return fileInput.click();
      }
      const topUploadBtn = event.target.closest('#protocol-upload-btn');
      if (topUploadBtn && topUploadBtn.dataset.protocolId) {
        const fileInput = document.getElementById('protocol-file-input');
        fileInput.dataset.protocolId = topUploadBtn.dataset.protocolId;
        return fileInput.click();
      }
      const delBtn = event.target.closest('[data-protocol-delete]');
      if (delBtn) return deleteProtocol(delBtn.dataset.protocolDelete);
      const delDocBtn = event.target.closest('[data-protocol-doc-delete]');
      if (delDocBtn) return deleteDocument(delDocBtn.dataset.protocolDocDelete, delDocBtn.dataset.protocolId);
    });

    document.getElementById('protocol-file-input')?.addEventListener('change', async (event) => {
      const file = event.target.files[0];
      const protocolId = event.target.dataset.protocolId;
      if (!file || !protocolId) return;
      const form = new FormData();
      form.append('file', file);
      const description = prompt('Descrição opcional do documento:', '') || '';
      if (description) form.append('description', description);
      await fetch(`${API_BASE}/protocols/${protocolId}/upload`, { method: 'POST', body: form });
      event.target.value = '';
      protocolState.docs.delete(protocolId);
      await renderDocuments(protocolState.protocols.find((item) => item.id === protocolId));
      showToast('Documento enviado com sucesso!');
    });

    const modalSave = document.getElementById('modal-save');
    if (modalSave) {
      modalSave.addEventListener('click', async () => {
        if (currentPanel === 'protocols') {
          try { await saveProtocolModal(); } catch { showToast('Não foi possível salvar esta ação', 'error'); }
        }
      });
    }
  }

  function overrideGlobals() {
    window.showPanel = function (panelName) {
      originalShowPanel(panelName);
      const addBtn = document.getElementById('add-btn');
      if (panelName === 'protocols') {
        if (addBtn) {
          addBtn.style.display = 'inline-block';
          addBtn.textContent = '+ Protocol';
        }
        refreshProtocols();
      } else if (addBtn) {
        addBtn.textContent = '+ Add';
      }
      if (panelName === 'dashboard') setTimeout(enhanceDashboard, 50);
    };

    window.filterTable = function (query) {
      if (currentPanel === 'protocols') {
        protocolState.search = String(query || '').trim().toLowerCase();
        return renderProtocolTable();
      }
      return originalFilterTable.apply(this, arguments);
    };

    window.renderDashboard = function () {
      originalRenderDashboard.apply(this, arguments);
      setTimeout(enhanceDashboard, 40);
    };
  }

  async function init() {
    injectSettingsUi();
    buildProtocolPanel();
    bindEvents();
    overrideGlobals();
    await syncServerUi();
    applyUi();
    if (currentPanel === 'dashboard') setTimeout(enhanceDashboard, 60);
    if (currentPanel === 'protocols') refreshProtocols();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
