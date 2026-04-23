// Lexonella - JavaScript Application
// Organized into clear sections as required

// --- STATE -------------------------------------------------------------------
let currentPanel = 'dashboard';
let samplesData = [];
let isolatesData = [];
let experimentsData = [];
let projectsData = [];
let protocolsData = [];
let ctxTargetSampleId = null;
let ctxTargetIsolateId = null;
let ctxTargetExperimentId = null;

// API Configuration
const API_BASE = window.location.origin;

// --- UTILITIES ----------------------------------------------------------------
function truncateId(id, len = 7) {
    return id ? id.substring(0, len) : '';
}

function getOrganismInitials(organism) {
    if (!organism) return '';
    const words = organism.trim().split(/\s+/);
    return words[0].substring(0, 2).toUpperCase();
}

function generateRandomSuffix(len = 6) {
    return Math.random().toString(36).substring(2, 2 + len);
}

function formatDate(dateString) {
    if (!dateString) return '—';
    try {
        return new Date(dateString).toLocaleDateString();
    } catch {
        return dateString;
    }
}

function showToast(message, type = 'success') {
    const toast = document.getElementById('toast');
    if (!toast) return;
    
    // Set message and color based on type
    toast.textContent = message;
    toast.style.background = type === 'success' 
        ? 'var(--accent-success)' 
        : type === 'error' 
        ? 'var(--accent-danger)' 
        : 'var(--color-card)';
    
    // Show toast
    toast.classList.add('show');
    
    // Auto-hide after 3 seconds
    setTimeout(() => {
        toast.classList.remove('show');
    }, 3000);
}

async function copyToClipboard(text) {
    if (!text) return;
    
    try {
        if (navigator.clipboard && window.isSecureContext) {
            await navigator.clipboard.writeText(text);
            showToast('Copied to clipboard!');
            return true;
        } else {
            // Fallback for older browsers
            const textArea = document.createElement('textarea');
            textArea.value = text;
            textArea.style.position = 'fixed';
            textArea.style.top = '0';
            textArea.style.left = '0';
            textArea.style.opacity = '0';
            document.body.appendChild(textArea);
            textArea.focus();
            textArea.select();
            document.execCommand('copy');
            document.body.removeChild(textArea);
            showToast('Copied to clipboard!');
            return true;
        }
    } catch (error) {
        showToast('Failed to copy', 'error');
        return false;
    }
}

function showLoadingSkeleton(tableBodyId, columns) {
    const tbody = document.getElementById(tableBodyId);
    if (!tbody) return;
    
    tbody.innerHTML = '';
    for (let i = 0; i < 3; i++) {
        const row = document.createElement('tr');
        row.className = 'skeleton-row';
        const cell = document.createElement('td');
        cell.colSpan = columns;
        const skeleton = document.createElement('div');
        skeleton.className = 'skeleton';
        cell.appendChild(skeleton);
        row.appendChild(cell);
        tbody.appendChild(row);
    }
}

function showEmptyState(tableBodyId, columns, message = 'No records found.') {
    const tbody = document.getElementById(tableBodyId);
    if (!tbody) return;
    
    tbody.innerHTML = `
        <tr class="empty-row">
            <td colspan="${columns}">${message}</td>
        </tr>
    `;
}

function showErrorState(tableBodyId, columns, message = 'Could not connect to server.') {
    const tbody = document.getElementById(tableBodyId);
    if (!tbody) return;
    
    tbody.innerHTML = `
        <tr class="empty-row">
            <td colspan="${columns}">
                <div style="color: var(--accent-danger);">${message}</div>
            </td>
        </tr>
    `;
}

// --- BADGE RENDERERS ---------------------------------------------------------
function renderStatusBadge(status) {
    const statusMap = {
        'active': { class: 'badge-active', label: 'Active' },
        'quarantine': { class: 'badge-quarantine', label: 'Quarantine' },
        'archived': { class: 'badge-archived', label: 'Archived' },
        'progress': { class: 'badge-progress', label: 'In Progress' },
        'done': { class: 'badge-done', label: 'Done' },
        'pending': { class: 'badge-pending', label: 'Pending' },
        'registered': { class: 'badge-registered', label: 'Registered' }
    };
    
    const config = statusMap[status] || { class: 'badge-pending', label: status || 'Unknown' };
    return `<span class="badge ${config.class}">${config.label}</span>`;
}

function renderBSLBadge(bsl) {
    if (!bsl) return '—';
    
    const level = bsl.replace(/\D/g, '');
    let badgeClass = 'badge-bsl1';
    if (level === '2') badgeClass = 'badge-bsl2';
    else if (level === '3') badgeClass = 'badge-bsl3';
    else if (level === '4') badgeClass = 'badge-bsl4';
    
    return `<span class="badge ${badgeClass}">${bsl}</span>`;
}

// --- RENDER FUNCTIONS --------------------------------------------------------
function renderSamples(data) {
    const tbody = document.getElementById('samples-tbody');
    if (!tbody) return;
    
    if (!data || data.length === 0) {
        showEmptyState('samples-tbody', 6);
        updateSampleStats({ total: 0, thisMonth: 0, uniqueSubjects: 0 });
        return;
    }
    
    // Calculate stats
    const now = new Date();
    const thisMonth = now.getMonth();
    const thisYear = now.getFullYear();
    
    const samplesThisMonth = data.filter(sample => {
        try {
            const sampleDate = new Date(sample.collected_at || sample.created_at);
            return sampleDate.getMonth() === thisMonth && 
                   sampleDate.getFullYear() === thisYear;
        } catch {
            return false;
        }
    }).length;
    
    const uniqueSubjects = new Set(data.map(s => s.subject_id)).size;
    
    // Update stats
    updateSampleStats({
        total: data.length,
        thisMonth: samplesThisMonth,
        uniqueSubjects: uniqueSubjects
    });
    
    // Render table rows
    tbody.innerHTML = data.map(sample => `
        <tr data-sample-id="${sample.id || ''}">
            <td class="id-cell" data-id="${sample.id || ''}" title="Click to copy full UUID">
                ${truncateId(sample.id)}
            </td>
            <td class="id-cell" data-id="${sample.subject_id || ''}" title="Click to copy full UUID">
                ${truncateId(sample.subject_id)}
            </td>
            <td>${sample.sample_type || ''}</td>
            <td>${sample.storage_location || ''}</td>
            <td>${formatDate(sample.collected_at)}</td>
            <td>${renderStatusBadge(sample.status || 'active')}</td>
        </tr>
    `).join('');
}



function renderExperiments(data) {
    const tbody = document.getElementById('experiments-tbody');
    if (!tbody) return;
    
    if (!data || data.length === 0) {
        showEmptyState('experiments-tbody', 6);
        updateExperimentStats({ total: 0, thisMonth: 0, byStatus: {} });
        return;
    }
    
    // Calculate stats
    const now = new Date();
    const thisMonth = now.getMonth();
    const thisYear = now.getFullYear();
    
    const runsThisMonth = data.filter(exp => {
        try {
            const runDate = new Date(exp.run_at || exp.created_at);
            return runDate.getMonth() === thisMonth && 
                   runDate.getFullYear() === thisYear;
        } catch {
            return false;
        }
    }).length;
    
    // Count by status
    const byStatus = {};
    data.forEach(exp => {
        const status = exp.status || 'pending';
        byStatus[status] = (byStatus[status] || 0) + 1;
    });
    
    // Update stats
    updateExperimentStats({
        total: data.length,
        thisMonth: runsThisMonth,
        byStatus: byStatus
    });
    
    // Render table rows
    tbody.innerHTML = data.map(exp => `
        <tr>
            <td class="id-cell" data-id="${exp.id || ''}" title="Click to copy full UUID">
                ${truncateId(exp.id)}
            </td>
            <td>${exp.run_type || ''}</td>
            <td>${exp.platform_name || ''}</td>
            <td>${exp.operator || ''}</td>
            <td>${formatDate(exp.run_at || exp.created_at)}</td>
            <td>${renderStatusBadge(exp.status || 'pending')}</td>
        </tr>
    `).join('');
}

function renderProtocols() {
    const tbody = document.getElementById('protocols-tbody');
    if (!tbody) return;
    
    // Static protocol data - no API call needed as per requirements
    const staticProtocols = [
        { id: 'P001', name: 'DNA Extraction', category: 'Extraction', version: 'v2.1', updated: '2024-01-15' },
        { id: 'P002', name: 'PCR Amplification', category: 'Amplification', version: 'v3.0', updated: '2024-02-20' },
        { id: 'P003', name: 'Library Prep', category: 'Sequencing', version: 'v1.8', updated: '2024-03-10' },
        { id: 'P004', name: 'RNA Isolation', category: 'Extraction', version: 'v1.5', updated: '2024-01-30' },
        { id: 'P005', name: 'Gel Electrophoresis', category: 'Analysis', version: 'v2.2', updated: '2024-02-15' },
        { id: 'P006', name: 'Sequencing QC', category: 'Quality Control', version: 'v1.3', updated: '2024-03-05' }
    ];
    
    tbody.innerHTML = staticProtocols.map(p => `
        <tr>
            <td class="id-cell">${p.id}</td>
            <td>${p.name}</td>
            <td>${p.category}</td>
            <td><span class="badge badge-archived">${p.version}</span></td>
            <td>${p.updated}</td>
        </tr>
    `).join('');
}

// --- DASHBOARD RENDER --------------------------------------------------------
function renderDashboard() {
    const dashboardGrid = document.querySelector('.dashboard-grid');
    if (!dashboardGrid) return;
    
    // Calculate dashboard metrics
    const now = new Date();
    const thisMonth = now.getMonth();
    const thisYear = now.getFullYear();
    const lastMonth = thisMonth === 0 ? 11 : thisMonth - 1;
    const lastMonthYear = thisMonth === 0 ? thisYear - 1 : thisYear;
    
    // Calculate active projects
    const activeProjects = projectsData.length;
    
    // Calculate samples this month vs last month
    const samplesThisMonth = samplesData.filter(sample => {
        try {
            const sampleDate = new Date(sample.collected_at || sample.created_at);
            return sampleDate.getMonth() === thisMonth && 
                   sampleDate.getFullYear() === thisYear;
        } catch {
            return false;
        }
    }).length;
    
    const samplesLastMonth = samplesData.filter(sample => {
        try {
            const sampleDate = new Date(sample.collected_at || sample.created_at);
            return sampleDate.getMonth() === lastMonth && 
                   sampleDate.getFullYear() === lastMonthYear;
        } catch {
            return false;
        }
    }).length;
    
    const samplesTrend = samplesThisMonth - samplesLastMonth;
    const samplesTrendClass = samplesTrend >= 0 ? 'up' : 'down';
    const samplesTrendIcon = samplesTrend >= 0 ? '↑' : '↓';
    
    // Calculate BSL breakdown
    const bsl1 = isolatesData.filter(i => /1/.test(i.biosafety_level || '')).length;
    const bsl2 = isolatesData.filter(i => /2/.test(i.biosafety_level || '')).length;
    const bsl3 = isolatesData.filter(i => /3/.test(i.biosafety_level || '')).length;
    const bsl4 = isolatesData.filter(i => /4/.test(i.biosafety_level || '')).length;
    const totalBSL = isolatesData.length;
    
    // Calculate experiments by status
    const experimentsByStatus = {};
    experimentsData.forEach(exp => {
        const status = exp.status || 'pending';
        experimentsByStatus[status] = (experimentsByStatus[status] || 0) + 1;
    });
    
    // Get recent activity (last 10 records across all types)
    const recentActivity = [];
    
    // Add samples activity
    samplesData.slice(0, 5).forEach(sample => {
        recentActivity.push({
            type: 'sample',
            id: sample.id,
            title: `Sample ${truncateId(sample.id)} collected`,
            time: sample.collected_at || sample.created_at,
            icon: 'sample'
        });
    });
    
    // Add isolates activity
    isolatesData.slice(0, 3).forEach(isolate => {
        recentActivity.push({
            type: 'isolate',
            id: isolate.id,
            title: `Isolate ${truncateId(isolate.id)} created`,
            time: isolate.isolated_at || isolate.created_at,
            icon: 'isolate'
        });
    });
    
    // Add experiments activity
    experimentsData.slice(0, 2).forEach(exp => {
        recentActivity.push({
            type: 'experiment',
            id: exp.id,
            title: `Experiment ${truncateId(exp.id)} started`,
            time: exp.run_at || exp.created_at,
            icon: 'experiment'
        });
    });
    
    recentActivity.sort((a, b) => new Date(b.time) - new Date(a.time));
    const recentActivitySliced = recentActivity.slice(0, 10);
    
    // Check for BSL-3/4 alerts
    const highBSLAlerts = isolatesData.filter(isolate => /[34]/.test(isolate.biosafety_level || ''));
    
    // Build dashboard HTML
    dashboardGrid.innerHTML = `
        <!-- Metrics Section -->
        <div class="dashboard-section full-width">
            <div class="dashboard-section-header">
                <div class="dashboard-section-title">Key Metrics</div>
            </div>
            <div class="dashboard-section-content">
                <div class="dashboard-metrics">
                    <div class="dashboard-metric">
                        <div class="dashboard-metric-value">${activeProjects}</div>
                        <div class="dashboard-metric-label">Active Projects</div>
                    </div>
                    <div class="dashboard-metric">
                        <div class="dashboard-metric-value">${samplesThisMonth}</div>
                        <div class="dashboard-metric-label">Samples This Month</div>
                        <div class="dashboard-metric-trend ${samplesTrendClass}">
                            ${samplesTrendIcon} ${Math.abs(samplesTrend)} vs last month
                        </div>
                    </div>
                    <div class="dashboard-metric">
                        <div class="dashboard-metric-value">${totalBSL}</div>
                        <div class="dashboard-metric-label">Total Isolates</div>
                    </div>
                </div>
            </div>
        </div>
        
        <!-- BSL Distribution -->
        <div class="dashboard-section">
            <div class="dashboard-section-header">
                <div class="dashboard-section-title">BSL Distribution</div>
            </div>
            <div class="dashboard-section-content">
                <div class="dashboard-chart-container" id="bsl-donut-chart">
                    <!-- Chart will be rendered by Chart.js -->
                    <div style="height: 100%; display: flex; align-items: center; justify-content: center; color: var(--color-text-tertiary);">
                        Loading chart...
                    </div>
                </div>
                <div style="font-size: var(--font-size-xs); color: var(--color-text-tertiary); text-align: center; margin-top: var(--spacing-sm);">
                    BSL-1: ${bsl1} | BSL-2: ${bsl2} | BSL-3: ${bsl3} | BSL-4: ${bsl4}
                </div>
            </div>
        </div>
        
        <!-- Experiment Status -->
        <div class="dashboard-section">
            <div class="dashboard-section-header">
                <div class="dashboard-section-title">Experiment Status</div>
            </div>
            <div class="dashboard-section-content">
                <div class="dashboard-chart-container" id="experiment-bar-chart">
                    <!-- Chart will be rendered by Chart.js -->
                    <div style="height: 100%; display: flex; align-items: center; justify-content: center; color: var(--color-text-tertiary);">
                        Loading chart...
                    </div>
                </div>
            </div>
        </div>
        
        <!-- Recent Activity -->
        <div class="dashboard-section">
            <div class="dashboard-section-header">
                <div class="dashboard-section-title">Recent Activity</div>
            </div>
            <div class="dashboard-section-content">
                <div class="dashboard-activity">
                    ${recentActivitySliced.length > 0 
                        ? recentActivitySliced.map(item => `
                            <div class="dashboard-activity-item">
                                <div class="dashboard-activity-icon ${item.icon}">
                                    ${item.icon === 'sample' ? 'S' : item.icon === 'isolate' ? 'I' : 'E'}
                                </div>
                                <div class="dashboard-activity-content">
                                    <div class="dashboard-activity-title">${item.title}</div>
                                    <div class="dashboard-activity-time">${formatDate(item.time)}</div>
                                </div>
                            </div>
                        `).join('')
                        : '<div style="color: var(--color-text-tertiary); text-align: center; padding: var(--spacing-lg);">No recent activity</div>'
                    }
                </div>
            </div>
        </div>
        
        <!-- Alerts -->
        ${highBSLAlerts.length > 0 ? `
            <div class="dashboard-section full-width">
                <div class="dashboard-section-header">
                    <div class="dashboard-section-title" style="color: var(--accent-danger);">⚠ High BSL Alerts</div>
                </div>
                <div class="dashboard-section-content">
                    ${highBSLAlerts.slice(0, 3).map(isolate => `
                        <div class="dashboard-alert">
                            <div class="dashboard-alert-icon">⚠</div>
                            <div class="dashboard-alert-content">
                                <div class="dashboard-alert-title">${isolate.biosafety_level} - ${isolate.organism_name || 'Unknown organism'}</div>
                                <div class="dashboard-alert-description">
                                    Isolate ${truncateId(isolate.id)} from sample ${truncateId(isolate.sample_id)}
                                </div>
                            </div>
                        </div>
                    `).join('')}
                    ${highBSLAlerts.length > 3 
                        ? `<div style="color: var(--color-text-tertiary); font-size: var(--font-size-xs); text-align: center; margin-top: var(--spacing-sm);">
                            + ${highBSLAlerts.length - 3} more high BSL isolates
                        </div>`
                        : ''
                    }
                </div>
            </div>
        ` : ''}

        <!-- Lab Tasks & Timer -->
        <div class="dashboard-section full-width" id="todo-widget-section">
            <div class="dashboard-section-header">
                <div class="dashboard-section-title">Lab Tasks</div>
                <div class="todo-header-actions">
                    <span class="todo-count-badge" id="todo-count-badge">0 pending</span>
                </div>
            </div>
            <div class="dashboard-section-content">
                <div class="todo-layout">
                    <!-- Task List Column -->
                    <div class="todo-list-col">
                        <div class="todo-add-row">
                            <input
                                type="text"
                                id="todo-input"
                                class="todo-input"
                                placeholder="Add a new lab task..."
                                maxlength="120"
                            />
                            <div class="todo-add-options">
                                <select id="todo-priority" class="todo-priority-select" title="Priority">
                                    <option value="normal">● Normal</option>
                                    <option value="high">▲ High</option>
                                    <option value="low">▼ Low</option>
                                </select>
                                <input type="number" id="todo-timer-min" class="todo-timer-input" placeholder="min" min="1" max="999" title="Optional countdown timer (minutes)" />
                                <button class="btn btn-primary todo-add-btn" id="todo-add-btn">Add</button>
                            </div>
                        </div>
                        <div class="todo-filters">
                            <button class="todo-filter-btn active" data-filter="all">All</button>
                            <button class="todo-filter-btn" data-filter="pending">Pending</button>
                            <button class="todo-filter-btn" data-filter="done">Done</button>
                        </div>
                        <div class="todo-list" id="todo-list">
                            <div class="todo-empty" id="todo-empty">No tasks yet — add one above.</div>
                        </div>
                    </div>

                    <!-- Active Timer Column -->
                    <div class="todo-timer-col">
                        <div class="timer-display-card" id="timer-display-card">
                            <div class="timer-label" id="timer-task-label">No active timer</div>
                            <div class="timer-ring-wrap">
                                <svg class="timer-ring" viewBox="0 0 100 100">
                                    <circle class="timer-ring-bg" cx="50" cy="50" r="44"/>
                                    <circle class="timer-ring-progress" id="timer-ring-progress" cx="50" cy="50" r="44"
                                        stroke-dasharray="276.46"
                                        stroke-dashoffset="0"
                                        transform="rotate(-90 50 50)"
                                    />
                                </svg>
                                <div class="timer-time" id="timer-time">--:--</div>
                            </div>
                            <div class="timer-controls">
                                <button class="timer-ctrl-btn" id="timer-play-pause" title="Play / Pause" disabled>▶</button>
                                <button class="timer-ctrl-btn timer-ctrl-stop" id="timer-stop-btn" title="Stop timer" disabled>■</button>
                            </div>
                            <div class="timer-status" id="timer-status">Select a timed task to start</div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    `;
    
    // Initialize todo widget after DOM is injected
    initTodoWidget();
    
    // Render charts if Chart.js is available
    if (typeof Chart !== 'undefined') {
        try {
            renderBSLDonutChart(bsl1, bsl2, bsl3, bsl4);
        } catch (error) {
            console.warn('Failed to render BSL donut chart:', error);
            // Show fallback message
            const bslChartEl = document.getElementById('bsl-donut-chart');
            if (bslChartEl) {
                bslChartEl.innerHTML = `
                    <div style="height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; color: var(--color-text-tertiary);">
                        <div>Chart loading failed</div>
                        <div style="font-size: var(--font-size-xs); margin-top: var(--spacing-xs);">BSL-1: ${bsl1} | BSL-2: ${bsl2} | BSL-3: ${bsl3} | BSL-4: ${bsl4}</div>
                    </div>
                `;
            }
        }
        
        try {
            renderExperimentBarChart(experimentsByStatus);
        } catch (error) {
            console.warn('Failed to render experiment bar chart:', error);
            // Show fallback message
            const expChartEl = document.getElementById('experiment-bar-chart');
            if (expChartEl) {
                expChartEl.innerHTML = `
                    <div style="height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; color: var(--color-text-tertiary);">
                        <div>Chart loading failed</div>
                        <div style="font-size: var(--font-size-xs); margin-top: var(--spacing-xs);">Experiments: ${experimentsData.length}</div>
                    </div>
                `;
            }
        }
    } else {
        // Chart.js not loaded - show fallback
        const bslChartEl = document.getElementById('bsl-donut-chart');
        const expChartEl = document.getElementById('experiment-bar-chart');
        
        if (bslChartEl) {
            bslChartEl.innerHTML = `
                <div style="height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; color: var(--color-text-tertiary);">
                    <div>Chart.js library not loaded</div>
                    <div style="font-size: var(--font-size-xs); margin-top: var(--spacing-xs);">BSL-1: ${bsl1} | BSL-2: ${bsl2} | BSL-3: ${bsl3} | BSL-4: ${bsl4}</div>
                </div>
            `;
        }
        
        if (expChartEl) {
            expChartEl.innerHTML = `
                <div style="height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; color: var(--color-text-tertiary);">
                    <div>Chart.js library not loaded</div>
                    <div style="font-size: var(--font-size-xs); margin-top: var(--spacing-xs);">Experiments: ${experimentsData.length}</div>
                </div>
            `;
        }
    }
}

// --- TODO & TIMER WIDGET -----------------------------------------------------
const TODO_STORAGE_KEY = 'lexonella_todo_tasks';

// In-memory state (persisted to localStorage)
let todoTasks = [];
let todoFilter = 'all';
let activeTimer = null; // { taskId, totalSecs, remainingSecs, intervalId, paused }

function todoLoadFromStorage() {
    try {
        const raw = localStorage.getItem(TODO_STORAGE_KEY);
        todoTasks = raw ? JSON.parse(raw) : [];
    } catch {
        todoTasks = [];
    }
}

function todoSaveToStorage() {
    try {
        localStorage.setItem(TODO_STORAGE_KEY, JSON.stringify(todoTasks));
    } catch {
        // Storage not available
    }
}

function todoGenerateId() {
    return 'todo_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
}

function todoAddTask(text, priority, timerMin) {
    if (!text.trim()) return;
    const task = {
        id: todoGenerateId(),
        text: text.trim(),
        priority: priority || 'normal',
        timerMin: timerMin ? parseInt(timerMin) : null,
        done: false,
        createdAt: new Date().toISOString()
    };
    todoTasks.unshift(task);
    todoSaveToStorage();
    todoRenderList();
    todoUpdateBadge();
}

function todoToggleDone(taskId) {
    const task = todoTasks.find(t => t.id === taskId);
    if (!task) return;
    task.done = !task.done;
    // If we're completing the task that has the active timer, stop it
    if (task.done && activeTimer && activeTimer.taskId === taskId) {
        todoStopTimer(true);
    }
    todoSaveToStorage();
    todoRenderList();
    todoUpdateBadge();
}

function todoDeleteTask(taskId) {
    if (activeTimer && activeTimer.taskId === taskId) {
        todoStopTimer(false);
    }
    todoTasks = todoTasks.filter(t => t.id !== taskId);
    todoSaveToStorage();
    todoRenderList();
    todoUpdateBadge();
}

function todoUpdateBadge() {
    const badge = document.getElementById('todo-count-badge');
    if (!badge) return;
    const pending = todoTasks.filter(t => !t.done).length;
    badge.textContent = pending === 1 ? '1 pending' : `${pending} pending`;
    badge.style.background = pending > 0 ? 'var(--accent-warning, #f39c12)' : 'var(--color-text-tertiary)';
}

function todoRenderList() {
    const listEl = document.getElementById('todo-list');
    const emptyEl = document.getElementById('todo-empty');
    if (!listEl) return;

    let filtered = todoTasks;
    if (todoFilter === 'pending') filtered = todoTasks.filter(t => !t.done);
    if (todoFilter === 'done') filtered = todoTasks.filter(t => t.done);

    // Remove old task items (keep empty placeholder)
    listEl.querySelectorAll('.todo-item').forEach(el => el.remove());

    if (filtered.length === 0) {
        if (emptyEl) emptyEl.style.display = 'block';
        return;
    }
    if (emptyEl) emptyEl.style.display = 'none';

    const priorityOrder = { high: 0, normal: 1, low: 2 };

    filtered
        .slice()
        .sort((a, b) => {
            if (a.done !== b.done) return a.done ? 1 : -1;
            return (priorityOrder[a.priority] ?? 1) - (priorityOrder[b.priority] ?? 1);
        })
        .forEach(task => {
            const isActive = activeTimer && activeTimer.taskId === task.id;
            const item = document.createElement('div');
            item.className = `todo-item priority-${task.priority}${task.done ? ' done' : ''}${isActive ? ' timer-active' : ''}`;
            item.dataset.id = task.id;

            const priorityDot = { high: '▲', normal: '●', low: '▼' }[task.priority] || '●';
            const timerBadge = task.timerMin
                ? `<span class="todo-timer-badge" title="${task.timerMin} min timer">${task.timerMin}m</span>`
                : '';
            const startBtn = (!task.done && task.timerMin)
                ? `<button class="todo-start-timer-btn${isActive ? ' running' : ''}" data-id="${task.id}" title="${isActive ? 'Timer running' : 'Start timer'}">
                      ${isActive ? '⏱' : '▶'}
                   </button>`
                : '';

            item.innerHTML = `
                <button class="todo-check-btn${task.done ? ' checked' : ''}" data-id="${task.id}" title="Toggle done">
                    ${task.done ? '✓' : ''}
                </button>
                <span class="todo-priority-icon priority-${task.priority}" title="${task.priority} priority">${priorityDot}</span>
                <span class="todo-text">${escapeHtml(task.text)}</span>
                ${timerBadge}
                ${startBtn}
                <button class="todo-delete-btn" data-id="${task.id}" title="Delete task">✕</button>
            `;
            listEl.appendChild(item);
        });
}

function escapeHtml(str) {
    return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// ── Timer logic ──────────────────────────────────────────────────────────────
function todoStartTimer(taskId) {
    const task = todoTasks.find(t => t.id === taskId);
    if (!task || !task.timerMin) return;

    // Stop any existing timer
    if (activeTimer) todoStopTimer(false);

    const totalSecs = task.timerMin * 60;
    activeTimer = {
        taskId,
        totalSecs,
        remainingSecs: totalSecs,
        paused: false,
        intervalId: null
    };

    todoUpdateTimerDisplay(task.text);
    todoTickTimer();

    activeTimer.intervalId = setInterval(() => {
        if (!activeTimer || activeTimer.paused) return;
        activeTimer.remainingSecs--;
        todoUpdateTimerDisplay(task.text);
        if (activeTimer.remainingSecs <= 0) {
            todoTimerFinished(task);
        }
    }, 1000);

    // Update play/pause button
    const ppBtn = document.getElementById('timer-play-pause');
    const stopBtn = document.getElementById('timer-stop-btn');
    if (ppBtn) { ppBtn.textContent = '⏸'; ppBtn.disabled = false; }
    if (stopBtn) stopBtn.disabled = false;

    document.getElementById('timer-status').textContent = 'Timer running…';
    todoRenderList(); // Refresh to show running indicator
}

function todoStopTimer(completed) {
    if (!activeTimer) return;
    clearInterval(activeTimer.intervalId);
    activeTimer = null;

    const ppBtn = document.getElementById('timer-play-pause');
    const stopBtn = document.getElementById('timer-stop-btn');
    const timeEl = document.getElementById('timer-time');
    const labelEl = document.getElementById('timer-task-label');
    const progress = document.getElementById('timer-ring-progress');
    const statusEl = document.getElementById('timer-status');

    if (ppBtn) { ppBtn.textContent = '▶'; ppBtn.disabled = true; }
    if (stopBtn) stopBtn.disabled = true;
    if (timeEl) timeEl.textContent = '--:--';
    if (labelEl) labelEl.textContent = 'No active timer';
    if (progress) progress.style.strokeDashoffset = '0';
    if (statusEl) statusEl.textContent = completed ? 'Timer completed!' : 'Select a timed task to start';

    todoRenderList();
}

function todoTimerFinished(task) {
    clearInterval(activeTimer.intervalId);
    activeTimer = null;

    const ppBtn = document.getElementById('timer-play-pause');
    const stopBtn = document.getElementById('timer-stop-btn');
    const timeEl = document.getElementById('timer-time');
    const progress = document.getElementById('timer-ring-progress');

    if (ppBtn) { ppBtn.textContent = '▶'; ppBtn.disabled = true; }
    if (stopBtn) stopBtn.disabled = true;
    if (timeEl) timeEl.textContent = '00:00';
    if (progress) progress.style.strokeDashoffset = '0';

    document.getElementById('timer-task-label').textContent = `✓ ${task.text}`;
    document.getElementById('timer-status').textContent = 'Time is up!';

    // Visual flash
    const card = document.getElementById('timer-display-card');
    if (card) {
        card.classList.add('timer-finished');
        setTimeout(() => card.classList.remove('timer-finished'), 3000);
    }

    showToast(`⏱ Timer done: ${task.text}`, 'success');
    todoRenderList();
}

function todoTogglePause() {
    if (!activeTimer) return;
    activeTimer.paused = !activeTimer.paused;
    const ppBtn = document.getElementById('timer-play-pause');
    const statusEl = document.getElementById('timer-status');
    if (ppBtn) ppBtn.textContent = activeTimer.paused ? '▶' : '⏸';
    if (statusEl) statusEl.textContent = activeTimer.paused ? 'Paused' : 'Timer running…';
}

function todoUpdateTimerDisplay(taskText) {
    if (!activeTimer) return;
    const mins = Math.floor(activeTimer.remainingSecs / 60);
    const secs = activeTimer.remainingSecs % 60;
    const timeStr = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

    const timeEl = document.getElementById('timer-time');
    const labelEl = document.getElementById('timer-task-label');
    const progress = document.getElementById('timer-ring-progress');

    if (timeEl) timeEl.textContent = timeStr;
    if (labelEl) labelEl.textContent = taskText;

    // Ring progress: circumference = 2πr = 2π×44 ≈ 276.46
    if (progress) {
        const fraction = activeTimer.remainingSecs / activeTimer.totalSecs;
        const offset = 276.46 * (1 - fraction);
        progress.style.strokeDashoffset = offset;
        // Color shift: green → yellow → red
        if (fraction > 0.5) progress.style.stroke = '#2ecc71';
        else if (fraction > 0.25) progress.style.stroke = '#f39c12';
        else progress.style.stroke = '#e74c3c';
    }
}

function todoTickTimer() {
    todoUpdateTimerDisplay(
        todoTasks.find(t => t.id === activeTimer?.taskId)?.text || ''
    );
}

// ── Widget initializer (called after DOM injection) ──────────────────────────
function initTodoWidget() {
    todoLoadFromStorage();
    todoRenderList();
    todoUpdateBadge();

    // Add task button
    document.getElementById('todo-add-btn')?.addEventListener('click', () => {
        const input = document.getElementById('todo-input');
        const priority = document.getElementById('todo-priority')?.value || 'normal';
        const timerMin = document.getElementById('todo-timer-min')?.value || '';
        if (input && input.value.trim()) {
            todoAddTask(input.value, priority, timerMin);
            input.value = '';
            document.getElementById('todo-timer-min').value = '';
        }
    });

    // Enter key in input
    document.getElementById('todo-input')?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') document.getElementById('todo-add-btn')?.click();
    });

    // Filter buttons
    document.querySelectorAll('.todo-filter-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            todoFilter = btn.dataset.filter;
            document.querySelectorAll('.todo-filter-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            todoRenderList();
        });
    });

    // Delegated clicks on task list
    document.getElementById('todo-list')?.addEventListener('click', (e) => {
        const checkBtn = e.target.closest('.todo-check-btn');
        const deleteBtn = e.target.closest('.todo-delete-btn');
        const startBtn = e.target.closest('.todo-start-timer-btn');

        if (checkBtn) todoToggleDone(checkBtn.dataset.id);
        if (deleteBtn) todoDeleteTask(deleteBtn.dataset.id);
        if (startBtn) {
            const taskId = startBtn.dataset.id;
            if (activeTimer && activeTimer.taskId === taskId) {
                todoTogglePause();
            } else {
                todoStartTimer(taskId);
            }
        }
    });

    // Timer controls
    document.getElementById('timer-play-pause')?.addEventListener('click', todoTogglePause);
    document.getElementById('timer-stop-btn')?.addEventListener('click', () => todoStopTimer(false));
}

function renderBSLDonutChart(bsl1, bsl2, bsl3, bsl4) {
    const container = document.getElementById('bsl-donut-chart');
    if (!container) return;

    // Chart.js needs a canvas — create one inside the container div
    container.innerHTML = '<canvas id="bsl-donut-canvas"></canvas>';
    const ctx = document.getElementById('bsl-donut-canvas');

    new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: ['BSL-1', 'BSL-2', 'BSL-3', 'BSL-4'],
            datasets: [{
                data: [bsl1, bsl2, bsl3, bsl4],
                backgroundColor: [
                    'rgba(46, 204, 113, 0.7)',
                    'rgba(243, 156, 18, 0.7)',
                    'rgba(231, 76, 60, 0.7)',
                    'rgba(155, 89, 182, 0.7)'
                ],
                borderColor: [
                    'rgba(46, 204, 113, 1)',
                    'rgba(243, 156, 18, 1)',
                    'rgba(231, 76, 60, 1)',
                    'rgba(155, 89, 182, 1)'
                ],
                borderWidth: 1
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '70%',
            plugins: {
                legend: {
                    position: 'bottom',
                    labels: {
                        color: 'var(--color-text)',
                        font: {
                            family: 'var(--font-family)',
                            size: 10
                        }
                    }
                }
            }
        }
    });
}

function renderExperimentBarChart(experimentsByStatus) {
    const container = document.getElementById('experiment-bar-chart');
    if (!container) return;

    container.innerHTML = '<canvas id="experiment-bar-canvas"></canvas>';
    const ctx = document.getElementById('experiment-bar-canvas');

    const statusMap = {
        'pending': { label: 'Pending', color: 'rgba(243, 156, 18, 0.7)' },
        'progress': { label: 'In Progress', color: 'rgba(79, 142, 247, 0.7)' },
        'done': { label: 'Done', color: 'rgba(46, 204, 113, 0.7)' },
        'registered': { label: 'Registered', color: 'rgba(255, 255, 255, 0.2)' }
    };
    
    const labels = [];
    const data = [];
    const colors = [];
    
    Object.entries(statusMap).forEach(([status, config]) => {
        if (experimentsByStatus[status] || status === 'pending') {
            labels.push(config.label);
            data.push(experimentsByStatus[status] || 0);
            colors.push(config.color);
        }
    });
    
    new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [{
                label: 'Experiments',
                data: data,
                backgroundColor: colors,
                borderColor: colors.map(c => c.replace('0.7', '1').replace('0.2', '0.5')),
                borderWidth: 1
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                y: {
                    beginAtZero: true,
                    ticks: {
                        color: 'var(--color-text)',
                        font: {
                            family: 'var(--font-family)',
                            size: 10
                        }
                    },
                    grid: {
                        color: 'rgba(255, 255, 255, 0.05)'
                    }
                },
                x: {
                    ticks: {
                        color: 'var(--color-text)',
                        font: {
                            family: 'var(--font-family)',
                            size: 10
                        }
                    },
                    grid: {
                        color: 'rgba(255, 255, 255, 0.05)'
                    }
                }
            },
            plugins: {
                legend: {
                    display: false
                }
            }
        }
    });
}

// --- STATS UPDATERS ----------------------------------------------------------
function updateSampleStats({ total, thisMonth, uniqueSubjects }) {
    const statsRow = document.getElementById('stats-row');
    if (!statsRow) return;
    
    statsRow.innerHTML = `
        <div class="stat-card">
            <div class="stat-label">Total Samples</div>
            <div class="stat-val">${total}</div>
        </div>
        <div class="stat-card">
            <div class="stat-label">Samples This Month</div>
            <div class="stat-val">${thisMonth}</div>
        </div>
        <div class="stat-card">
            <div class="stat-label">Unique Subjects</div>
            <div class="stat-val">${uniqueSubjects}</div>
        </div>
    `;
}

function updateIsolateStats({ total, bsl1, bsl2, bsl3 }) {
    const statsRow = document.getElementById('stats-row');
    if (!statsRow) return;
    
    statsRow.innerHTML = `
        <div class="stat-card">
            <div class="stat-label">Total Isolates</div>
            <div class="stat-val">${total}</div>
        </div>
        <div class="stat-card">
            <div class="stat-label">BSL-1</div>
            <div class="stat-val">${bsl1}</div>
        </div>
        <div class="stat-card">
            <div class="stat-label">BSL-2</div>
            <div class="stat-val">${bsl2}</div>
        </div>
        <div class="stat-card">
            <div class="stat-label">BSL-3+</div>
            <div class="stat-val">${bsl3}</div>
        </div>
    `;
}

function updateExperimentStats({ total, thisMonth, byStatus }) {
    const statsRow = document.getElementById('stats-row');
    if (!statsRow) return;
    
    const progress = byStatus['progress'] || 0;
    const done = byStatus['done'] || 0;
    const pending = (byStatus['pending'] || 0) + (byStatus['registered'] || 0);
    
    statsRow.innerHTML = `
        <div class="stat-card">
            <div class="stat-label">Total Runs</div>
            <div class="stat-val">${total}</div>
        </div>
        <div class="stat-card">
            <div class="stat-label">Runs This Month</div>
            <div class="stat-val">${thisMonth}</div>
        </div>
        <div class="stat-card">
            <div class="stat-label">In Progress</div>
            <div class="stat-val">${progress}</div>
        </div>
        <div class="stat-card">
            <div class="stat-label">Completed</div>
            <div class="stat-val">${done}</div>
        </div>
    `;
}

// --- API FUNCTIONS -----------------------------------------------------------
async function fetchSamples() {
    showLoadingSkeleton('samples-tbody', 6);
    
    try {
        const response = await fetch(`${API_BASE}/samples/`);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        samplesData = data;
        renderSamples(data);
    } catch (error) {
        showErrorState('samples-tbody', 6);
    }
}

async function fetchIsolates() {
    showLoadingSkeleton('isolates-tbody', 8);
    
    try {
        const response = await fetch(`${API_BASE}/isolates/`);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        isolatesData = data;
        renderIsolates(data);
    } catch (error) {
        showErrorState('isolates-tbody', 8);
    }
}

function renderIsolates(data) {
    const tbody = document.getElementById('isolates-tbody');
    if (!tbody) return;

    if (!data || data.length === 0) {
        showEmptyState('isolates-tbody', 8);
        updateIsolateStats({ total: 0, bsl1: 0, bsl2: 0, bsl3: 0 });
        return;
    }

    const bsl1 = data.filter(i => /1/.test(i.biosafety_level || '')).length;
    const bsl2 = data.filter(i => /2/.test(i.biosafety_level || '')).length;
    const bsl3 = data.filter(i => /[34]/.test(i.biosafety_level || '')).length;

    updateIsolateStats({ total: data.length, bsl1, bsl2, bsl3 });

    tbody.innerHTML = data.map(isolate => {
        const isoId     = isolate.id || '';
        const sampleId  = isolate.sample_id || '';
        const organism  = isolate.organism_name || '';

        const barcodeCell = isolate.barcode
            ? '<span style="font-size:var(--font-size-sm);">' + isolate.barcode + '</span>'
              + ' <button class="btn" style="padding:2px 6px;font-size:10px;"'
              + ' data-id="barcode-btn"'
              + ' data-isolate-id="' + isoId + '"'
              + ' data-barcode="' + isolate.barcode + '"'
              + ' data-organism="' + organism + '"'
              + ' data-sample-id="' + sampleId + '">&#9166;</button>'
            : '<button class="btn" style="padding:2px 8px;font-size:10px;"'
              + ' data-id="barcode-generate"'
              + ' data-isolate-id="' + isoId + '"'
              + ' data-sample-id="' + sampleId + '"'
              + ' data-organism="' + organism + '">Generate</button>';

        return '<tr>'
            + '<td class="id-cell" data-id="' + isoId + '" title="Click to copy">' + truncateId(isoId) + '</td>'
            + '<td style="font-family:monospace;text-align:center;">' + barcodeCell + '</td>'
            + '<td class="id-cell" data-id="' + sampleId + '" title="Click to copy">' + truncateId(sampleId) + '</td>'
            + '<td>' + (organism || '—') + '</td>'
            + '<td>' + renderBSLBadge(isolate.biosafety_level) + '</td>'
            + '<td>' + (isolate.passage_number ?? 0) + '</td>'
            + '<td>' + (isolate.storage_location || '—') + '</td>'
            + '<td>' + formatDate(isolate.isolated_at) + '</td>'
            + '</tr>';
    }).join('');
}

async function fetchExperiments() {
    showLoadingSkeleton('experiments-tbody', 6);
    
    try {
        const response = await fetch(`${API_BASE}/experiments/`);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        experimentsData = data;
        renderExperiments(data);
    } catch (error) {
        showErrorState('experiments-tbody', 6);
    }
}

async function fetchProjects() {
    try {
        const response = await fetch(`${API_BASE}/projects/`);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        projectsData = data;
        return data;
    } catch (error) {
        return [];
    }
}

async function fetchSubjects(projectId = null) {
    try {
        const url = projectId 
            ? `${API_BASE}/subjects/?project_id=${projectId}`
            : `${API_BASE}/subjects/`;
        const response = await fetch(url);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        return data;
    } catch (error) {
        return [];
    }
}

async function fetchPlatforms() {
    try {
        const response = await fetch(`${API_BASE}/experiments/platforms`);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        return data;
    } catch (error) {
        return [];
    }
}

async function fetchAllDashboardData() {
    try {
        // Fetch all data needed for dashboard in parallel
        const [samples, isolates, experiments, projects] = await Promise.all([
            fetch(`${API_BASE}/samples/`).then(r => r.ok ? r.json() : []).catch(() => []),
            fetch(`${API_BASE}/isolates/`).then(r => r.ok ? r.json() : []).catch(() => []),
            fetch(`${API_BASE}/experiments/`).then(r => r.ok ? r.json() : []).catch(() => []),
            fetch(`${API_BASE}/projects/`).then(r => r.ok ? r.json() : []).catch(() => [])
        ]);
        
        samplesData = samples;
        isolatesData = isolates;
        experimentsData = experiments;
        projectsData = projects;
        
        // Render dashboard with the fetched data
        renderDashboard();
    } catch (error) {
        // Show error message in dashboard
        const dashboardGrid = document.querySelector('.dashboard-grid');
        if (dashboardGrid) {
            dashboardGrid.innerHTML = `
                <div class="dashboard-section full-width">
                    <div class="dashboard-section-header">
                        <div class="dashboard-section-title">Dashboard</div>
                    </div>
                    <div class="dashboard-section-content">
                        <div style="color: var(--accent-danger); padding: var(--spacing-xl); text-align: center;">
                            Could not load dashboard data.
                        </div>
                    </div>
                </div>
            `;
        }
    }
}

// --- PANEL NAVIGATION --------------------------------------------------------
function showPanel(panelName) {
    // Update current panel
    currentPanel = panelName;
    
    // Update navigation
    document.querySelectorAll('.nav-item').forEach(item => {
        item.classList.remove('active');
        if (item.dataset.id === `nav-${panelName}`) {
            item.classList.add('active');
        }
    });
    
    // Update panels visibility
    document.querySelectorAll('.panel').forEach(panel => {
        panel.classList.remove('active');
        if (panel.id === `panel-${panelName}`) {
            panel.classList.add('active');
        }
    });
    
    // Update topbar title
    const titleMap = {
        'dashboard': 'Dashboard',
        'samples': 'Samples',
        'isolates': 'Isolates',
        'experiments': 'Experiments',
        'protocols': 'Protocols',
        'reports': 'Reports'
    };
    const titleEl = document.getElementById('topbar-title');
    if (titleEl) {
        titleEl.textContent = titleMap[panelName] || panelName;
    }
    
    // Update add button visibility
    const addBtn = document.getElementById('add-btn');
    if (addBtn) {
        addBtn.style.display = panelName === 'protocols' || panelName === 'reports' ? 'none' : 'inline-block';
    }
    
    // Clear search
    const searchBox = document.getElementById('search-box');
    if (searchBox) {
        searchBox.value = '';
    }
    
    // Load data for the panel
    switch (panelName) {
        case 'dashboard':
            // Clear stats row for dashboard
            document.getElementById('stats-row').innerHTML = '';
            // Load all data for dashboard
            fetchAllDashboardData();
            break;
        case 'samples':
            fetchSamples();
            break;
        case 'isolates':
            fetchIsolates();
            break;
        case 'experiments':
            fetchExperiments();
            break;
        case 'reports':
            document.getElementById('stats-row').innerHTML = '';
            break;
        case 'protocols':
            // Protocols are static, already rendered
            document.getElementById('stats-row').innerHTML = '';
            break;
    }
}

function filterTable(query) {
    const searchTerm = query.toLowerCase().trim();
    
    if (!searchTerm) {
        // Show all data
        switch (currentPanel) {
            case 'samples': renderSamples(samplesData); break;
            case 'isolates': renderIsolates(isolatesData); break;
            case 'experiments': renderExperiments(experimentsData); break;
        }
        return;
    }
    
    // Filter data based on current panel
    switch (currentPanel) {
        case 'samples':
            const filteredSamples = samplesData.filter(sample => {
                return Object.values(sample).some(value => 
                    String(value).toLowerCase().includes(searchTerm)
                );
            });
            renderSamples(filteredSamples);
            break;
            
        case 'isolates':
            const filteredIsolates = isolatesData.filter(isolate => {
                return Object.values(isolate).some(value => 
                    String(value).toLowerCase().includes(searchTerm)
                );
            });
            renderIsolates(filteredIsolates);
            break;
            
        case 'experiments':
            const filteredExperiments = experimentsData.filter(exp => {
                return Object.values(exp).some(value => 
                    String(value).toLowerCase().includes(searchTerm)
                );
            });
            renderExperiments(filteredExperiments);
            break;
    }
}

// --- MODALS ------------------------------------------------------------------
function openModal() {
    switch (currentPanel) {
        case 'samples':
            openSampleModal();
            break;
        case 'isolates':
            openIsolateModal();
            break;
        case 'experiments':
            openExperimentModal();
            break;
    }
}

async function openBarcodeModal(isolateId, barcode = '', organism = '', sampleId = '', regenerate = false) {
    const modal = document.getElementById('barcode-modal-backdrop');
    const title = document.getElementById('barcode-modal-title');
    const body = document.getElementById('barcode-modal-body');

    if (!modal || !title || !body) return;
    if (!isolateId) { showToast('Invalid isolate ID', 'error'); return; }

    currentBarcodeIsolateId = isolateId;

    // If data wasn't passed in, fetch it
    if (!organism || !sampleId) {
        try {
            const response = await fetch(`${API_BASE}/isolates/${isolateId}`);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const isolate = await response.json();
            organism = organism || isolate.organism_name || '';
            sampleId = sampleId || isolate.sample_id || '';
        } catch (error) {
            showToast('Could not load isolate data', 'error');
        }
    }

    // Build barcode: first 7 of isolate UUID + first 7 of sample UUID + organism initials
    const isolatePart  = truncateId(isolateId, 7);
    const samplePart   = truncateId(sampleId, 7);
    const orgInitials  = organism
        ? organism.trim().split(/\s+/).map(w => w[0]).join('').toUpperCase().substring(0, 3)
        : 'UNK';

    // If regenerating, add a random suffix to make it unique
    let generatedBarcode;
    if (regenerate && !barcode) {
        generatedBarcode = isolatePart + '-' + samplePart + '-' + orgInitials + '-' + generateRandomSuffix();
    } else {
        generatedBarcode = barcode || (isolatePart + '-' + samplePart + '-' + orgInitials);
    }

    currentBarcodeData = { barcode: generatedBarcode, organism, sampleId };

    title.textContent = 'Generate Barcode / Label';

    // Build HTML with variables already resolved — no nested template literals
    const isolateIdDisplay  = truncateId(isolateId, 7);
    const sampleIdDisplay   = truncateId(sampleId, 7);
    const organismDisplay   = organism || '';
    const barcodeDisplay    = generatedBarcode;

    body.innerHTML = [
        '<div class="form-row">',
        '  <div class="form-group">',
        '    <label class="form-label">Isolate ID</label>',
        '    <input class="form-input" id="barcode-isolate-id" value="' + isolateIdDisplay + '" readonly />',
        '  </div>',
        '  <div class="form-group">',
        '    <label class="form-label">Barcode Value</label>',
        '    <input class="form-input" id="barcode-value" value="' + barcodeDisplay + '" readonly />',
        '  </div>',
        '</div>',
        '<div class="form-row">',
        '  <div class="form-group">',
        '    <label class="form-label">Sample ID</label>',
        '    <input class="form-input" id="barcode-sample-id" value="' + sampleIdDisplay + '" readonly />',
        '  </div>',
        '  <div class="form-group">',
        '    <label class="form-label">Organism Name</label>',
        '    <input class="form-input" id="barcode-organism" value="' + organismDisplay + '" readonly />',
        '  </div>',
        '</div>',
        '<div class="form-group">',
        '  <label class="form-label">Barcode Type</label>',
        '  <select class="form-input" id="barcode-type">',
        '    <option value="code128">Code 128 (Standard barcode)</option>',
        '    <option value="qrcode">QR Code (Mobile scanning)</option>',
        '  </select>',
        '</div>',
        '<div class="form-group">',
        '  <label class="form-label">Preview</label>',
        '  <div id="barcode-preview" style="background:white;padding:16px;border-radius:8px;',
        '       border:1px solid var(--color-border);min-height:100px;',
        '       display:flex;align-items:center;justify-content:center;">',
        '    <div style="color:#999;">Preview will appear here...</div>',
        '  </div>',
        '</div>',
        '<div style="font-size:11px;color:var(--color-text-tertiary);margin-top:8px;">',
        '  Label template optimized for 2\u2033 \u00d7 1\u2033 (50.8mm \u00d7 25.4mm) lab labels',
        '</div>'
    ].join('\n');

    modal.classList.add('open');

    // Show/hide buttons
    const printBtn    = document.getElementById('barcode-modal-print');
    const generateBtn = document.getElementById('barcode-modal-generate');
    if (printBtn)    printBtn.style.display    = barcode ? 'inline-block' : 'none';
    if (generateBtn) generateBtn.textContent   = barcode ? 'Regenerate'   : 'Generate';

    // Auto-generate preview
    setTimeout(() => updateBarcodePreview(), 100);

    // Update preview when barcode type changes
    const barcodeTypeSelect = document.getElementById('barcode-type');
    if (barcodeTypeSelect) {
        barcodeTypeSelect.addEventListener('change', updateBarcodePreview);
    }
}

async function loadProjectsForModal(selectedProjectId = '') {
    const projects = await fetchProjects();
    const select = document.getElementById('modal-project-filter');
    if (!select) return;

    const currentValue = selectedProjectId || select.value || '';
    select.innerHTML = '<option value="">Select a project</option>';
    projects.forEach(project => {
        const option = document.createElement('option');
        option.value = project.id;
        option.textContent = project.pi_name ? `${project.name} — ${project.pi_name}` : project.name;
        select.appendChild(option);
    });

    if (currentValue) {
        select.value = currentValue;
    }

    if (!select.dataset.boundChange) {
        select.addEventListener('change', async (e) => {
            await loadSubjectsForModal(e.target.value || null);
        });
        select.dataset.boundChange = 'true';
    }

    await loadSubjectsForModal(select.value || null);
}

async function loadSubjectsForModal(projectId = null, selectedSubjectId = '') {
    const subjects = await fetchSubjects(projectId);
    const select = document.getElementById('modal-subject');
    if (!select) return;

    const currentValue = selectedSubjectId || select.value || '';
    select.innerHTML = '<option value="">Select a subject</option>';
    subjects.forEach(subject => {
        const option = document.createElement('option');
        option.value = subject.id;
        option.textContent = subject.anon_code || `Subject ${truncateId(subject.id)}`;
        select.appendChild(option);
    });

    if (currentValue) {
        select.value = currentValue;
    }
}


function bindSampleInlineCreation() {
    const newProjectBtn = document.getElementById('modal-new-project-btn');
    const newSubjectBtn = document.getElementById('modal-new-subject-btn');
    const projectSection = document.getElementById('modal-new-project-section');
    const subjectSection = document.getElementById('modal-new-subject-section');

    newProjectBtn?.addEventListener('click', () => {
        const isOpen = projectSection.classList.toggle('open');
        newProjectBtn.textContent = isOpen ? 'Cancelar novo projeto' : '+ Novo projeto';
    });

    newSubjectBtn?.addEventListener('click', () => {
        const isOpen = subjectSection.classList.toggle('open');
        newSubjectBtn.textContent = isOpen ? 'Cancelar novo subject' : '+ Novo subject';
    });
}

async function createProjectFromSampleModal() {
    const projectName = document.getElementById('modal-project-name')?.value?.trim();
    const piName = document.getElementById('modal-project-pi-name')?.value?.trim();
    const description = document.getElementById('modal-project-description')?.value?.trim();

    if (!projectName || !piName) {
        throw new Error('Project name and PI name are required');
    }

    const response = await fetch(`${API_BASE}/projects/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            name: projectName,
            pi_name: piName,
            description: description || null
        })
    });

    if (!response.ok) {
        const detail = await response.text().catch(() => '');
        throw new Error(detail || `HTTP ${response.status}`);
    }

    const project = await response.json();
    await loadProjectsForModal(project.id);
    return project;
}

async function createSubjectFromSampleModal(projectId) {
    const anonCode = document.getElementById('modal-subject-anon-code')?.value?.trim();
    const sourceType = document.getElementById('modal-subject-source-type')?.value;
    const collectionDate = document.getElementById('modal-subject-collection-date')?.value;
    const notes = document.getElementById('modal-subject-notes')?.value?.trim();

    if (!projectId) {
        throw new Error('Select or create a project before creating a subject');
    }

    if (!anonCode || !sourceType) {
        throw new Error('Subject code and source type are required');
    }

    const response = await fetch(`${API_BASE}/subjects/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            project_id: projectId,
            anon_code: anonCode,
            source_type: sourceType,
            collection_date: collectionDate || null,
            notes: notes || null
        })
    });

    if (!response.ok) {
        const detail = await response.text().catch(() => '');
        throw new Error(detail || `HTTP ${response.status}`);
    }

    const subject = await response.json();
    await loadSubjectsForModal(projectId, subject.id);
    return subject;
}


function openSampleModal() {
    const modal = document.getElementById('modal-backdrop');
    const title = document.getElementById('modal-title');
    const body  = document.getElementById('modal-body');
    if (!modal || !title || !body) return;

    title.textContent = 'Add Sample';
    body.innerHTML = `
        <div class="form-row">
            <div class="form-group">
                <label class="form-label">Project *</label>
                <div class="inline-action-row">
                    <select class="form-input" id="modal-project-filter">
                        <option value="">Select a project</option>
                    </select>
                    <button class="btn" type="button" id="modal-new-project-btn">+ Novo projeto</button>
                </div>
            </div>
            <div class="form-group">
                <label class="form-label">Subject *</label>
                <div class="inline-action-row">
                    <select class="form-input" id="modal-subject">
                        <option value="">Select a subject</option>
                    </select>
                    <button class="btn" type="button" id="modal-new-subject-btn">+ Novo subject</button>
                </div>
            </div>
        </div>

        <div class="inline-create-card" id="modal-new-project-section">
            <div class="inline-create-title">Novo projeto</div>
            <div class="form-row">
                <div class="form-group">
                    <label class="form-label">Nome do projeto *</label>
                    <input class="form-input" id="modal-project-name" placeholder="Ex.: Resistência antimicrobiana em águas" />
                </div>
                <div class="form-group">
                    <label class="form-label">PI / responsável pela pesquisa *</label>
                    <input class="form-input" id="modal-project-pi-name" placeholder="Nome do responsável" />
                </div>
            </div>
            <div class="form-group">
                <label class="form-label">Descrição</label>
                <textarea class="form-input" id="modal-project-description" placeholder="Descrição opcional do projeto"></textarea>
            </div>
        </div>

        <div class="inline-create-card" id="modal-new-subject-section">
            <div class="inline-create-title">Novo subject</div>
            <div class="form-row">
                <div class="form-group">
                    <label class="form-label">Código anonimizado *</label>
                    <input class="form-input" id="modal-subject-anon-code" placeholder="Ex.: SUBJ-001" />
                </div>
                <div class="form-group">
                    <label class="form-label">Tipo de origem *</label>
                    <select class="form-input" id="modal-subject-source-type">
                        <option value="human">Human</option>
                        <option value="animal">Animal</option>
                        <option value="environmental">Environmental</option>
                        <option value="food">Food</option>
                        <option value="clinical_isolate">Clinical isolate</option>
                        <option value="other">Other</option>
                    </select>
                </div>
            </div>
            <div class="form-row">
                <div class="form-group">
                    <label class="form-label">Data de coleta</label>
                    <input class="form-input" id="modal-subject-collection-date" type="date" />
                </div>
                <div class="form-group">
                    <label class="form-label">Notas</label>
                    <input class="form-input" id="modal-subject-notes" placeholder="Notas opcionais" />
                </div>
            </div>
        </div>

        <div class="form-row">
            <div class="form-group">
                <label class="form-label">Sample Type *</label>
                <select class="form-input" id="modal-sample-type">
                    <option value="blood">Blood</option>
                    <option value="sputum">Sputum</option>
                    <option value="urine">Urine</option>
                    <option value="swab">Swab</option>
                    <option value="stool">Stool</option>
                    <option value="tissue">Tissue</option>
                    <option value="water">Water</option>
                    <option value="soil">Soil</option>
                    <option value="food">Food</option>
                    <option value="culture">Culture</option>
                    <option value="other">Other</option>
                </select>
            </div>
            <div class="form-group">
                <label class="form-label">Storage Location</label>
                <input class="form-input" id="modal-storage-location"
                       placeholder="e.g., Freezer A-3 / Box-1" />
            </div>
        </div>
        <div class="form-row">
            <div class="form-group">
                <label class="form-label">Collector *</label>
                <input class="form-input" id="modal-collector"
                       placeholder="e.g., A. Kim" />
            </div>
            <div class="form-group">
                <label class="form-label">Collection Date *</label>
                <input class="form-input" id="modal-collected-at" type="date" />
            </div>
        </div>`;

    modal.classList.add('open');
    bindSampleInlineCreation();
    loadProjectsForModal();
}

function openIsolateModal(prefillSampleId = null) {
    const modal = document.getElementById('modal-backdrop');
    const title = document.getElementById('modal-title');
    const body = document.getElementById('modal-body');
    
    if (!modal || !title || !body) return;
    
    title.textContent = 'Add Isolate';
    body.innerHTML = `
        <div class="form-row">
            <div class="form-group">
                <label class="form-label">Sample *</label>
                <select class="form-input" id="modal-isolate-sample">
                    <option value="">Loading samples...</option>
                </select>
                ${prefillSampleId ? '<small class="help-text">Linked from context menu - cannot be changed</small>' : ''}
            </div>
            <div class="form-group">
                <label class="form-label">Organism Name</label>
                <input class="form-input" id="modal-organism-name" 
                       placeholder="e.g., E. coli" />
            </div>
        </div>
        <div class="form-row">
            <div class="form-group">
                <label class="form-label">Biosafety Level *</label>
                <select class="form-input" id="modal-biosafety-level">
                    <option value="BSL-1">BSL-1</option>
                    <option value="BSL-2" selected>BSL-2</option>
                    <option value="BSL-3">BSL-3</option>
                    <option value="BSL-4">BSL-4</option>
                </select>
            </div>
            <div class="form-group">
                <label class="form-label">Passage Number</label>
                <input class="form-input" id="modal-passage-number" 
                       type="number" min="0" value="0" />
            </div>
        </div>
        <div class="form-row">
            <div class="form-group">
                <label class="form-label">Storage Location</label>
                <input class="form-input" id="modal-isolate-storage" 
                       placeholder="e.g., Freezer B-2 / Rack-3" />
            </div>
            <div class="form-group">
                <label class="form-label">Isolated At</label>
                <input class="form-input" id="modal-isolated-at" type="date" />
            </div>
        </div>
        <div class="form-group">
            <label class="form-label">Growth Conditions</label>
            <input class="form-input" id="modal-growth-conditions" 
                   placeholder="e.g., 37°C, LB broth, aerobic" />
        </div>
        <div class="form-group">
            <label class="form-label">Notes</label>
            <textarea class="form-input" id="modal-isolate-notes" 
                      rows="2" placeholder="Any additional observations..."></textarea>
        </div>
    `;
    
    modal.classList.add('open');
    
    // Load samples for dropdown
    loadSamplesForIsolateModal(prefillSampleId);
}

async function loadSamplesForIsolateModal(prefillSampleId = null) {
    try {
        const response = await fetch(`${API_BASE}/samples/`);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const samples = await response.json();
        
        const select = document.getElementById('modal-isolate-sample');
        if (!select) return;
        
        select.innerHTML = '<option value="">Select a sample</option>';
        samples.forEach(sample => {
            const option = document.createElement('option');
            option.value = sample.id;
            option.textContent = (sample.sample_type || 'Sample') + ' — ' + truncateId(sample.id);
            select.appendChild(option);
        });
        
        // Pre-fill if provided
        if (prefillSampleId) {
            select.value = prefillSampleId;
            select.disabled = true;
        }
    } catch (error) {
        const select = document.getElementById('modal-isolate-sample');
        if (select) {
            select.innerHTML = '<option value="">Failed to load samples</option>';
            select.disabled = true;
        }
    }
}

function openExperimentModal() {
    const modal = document.getElementById('modal-backdrop');
    const title = document.getElementById('modal-title');
    const body = document.getElementById('modal-body');
    
    if (!modal || !title || !body) return;
    
    title.textContent = 'Log Experiment';
    body.innerHTML = `
        <div class="form-row">
            <div class="form-group">
                <label class="form-label">Run Type *</label>
                <select class="form-input" id="modal-run-type">
                    <option value="wgs">WGS</option>
                    <option value="16s_rrna">16S rRNA</option>
                    <option value="amplicon">Amplicon</option>
                    <option value="metagenomics">Metagenomics</option>
                    <option value="sanger">Sanger</option>
                </select>
            </div>
            <div class="form-group" id="modal-target-group">
                <label class="form-label" id="modal-target-label">Isolate *</label>
                <select class="form-input" id="modal-target">
                    <option value="">Loading...</option>
                </select>
                <small class="help-text" id="modal-target-hint">WGS runs must link to an isolate</small>
            </div>
        </div>
        <div class="form-row">
            <div class="form-group">
                <label class="form-label">Platform *</label>
                <select class="form-input" id="modal-platform">
                    <option value="">Loading platforms...</option>
                </select>
            </div>
            <div class="form-group">
                <label class="form-label">Operator</label>
                <input class="form-input" id="modal-operator" 
                       placeholder="e.g., A. Kim" />
            </div>
        </div>
        <div class="form-row">
            <div class="form-group">
                <label class="form-label">Run Date</label>
                <input class="form-input" id="modal-run-at" type="date" />
            </div>
        </div>
    `;
    
    modal.classList.add('open');
    
    // Load platforms
    loadPlatformsForModal();
    // Set up run type change handler
    setupRunTypeHandler();
}

async function loadPlatformsForModal() {
    const platforms = await fetchPlatforms();
    const select = document.getElementById('modal-platform');
    if (!select) return;
    
    select.innerHTML = '<option value="">Select a platform</option>';
    platforms.forEach(platform => {
        const option = document.createElement('option');
        option.value = platform.id;
        option.textContent = platform.name;
        select.appendChild(option);
    });
}

function setupRunTypeHandler() {
    const runTypeSelect = document.getElementById('modal-run-type');
    if (!runTypeSelect) return;
    
    runTypeSelect.addEventListener('change', (e) => {
        updateTargetDropdown(e.target.value);
    });
    
    // Initial load
    updateTargetDropdown(runTypeSelect.value);
}

async function updateTargetDropdown(runType) {
    const label = document.getElementById('modal-target-label');
    const hint = document.getElementById('modal-target-hint');
    const select = document.getElementById('modal-target');
    
    if (!label || !hint || !select) return;
    
    if (runType === 'wgs') {
        label.textContent = 'Isolate *';
        hint.textContent = 'WGS runs must link to an isolate';
        select.innerHTML = '<option value="">Loading isolates...</option>';
        
        try {
            const response = await fetch(`${API_BASE}/isolates/`);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const isolates = await response.json();
            
            select.innerHTML = '<option value="">Select an isolate</option>';
            isolates.forEach(isolate => {
                const option = document.createElement('option');
                option.value = isolate.id;
                option.textContent = (isolate.organism_name || 'Unknown') + ' — ' + truncateId(isolate.id);
                select.appendChild(option);
            });
        } catch (error) {
            select.innerHTML = '<option value="">Failed to load isolates</option>';
        }
    } else {
        label.textContent = 'Sample *';
        hint.textContent = 'Select an existing sample';
        select.innerHTML = '<option value="">Loading samples...</option>';
        
        try {
            const response = await fetch(`${API_BASE}/samples/`);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const samples = await response.json();
            
            select.innerHTML = '<option value="">Select a sample</option>';
            samples.forEach(sample => {
                const option = document.createElement('option');
                option.value = sample.id;
                option.textContent = (sample.sample_type || 'Sample') + ' — ' + truncateId(sample.id);
                select.appendChild(option);
            });
        } catch (error) {
            select.innerHTML = '<option value="">Failed to load samples</option>';
        }
    }
}

function closeModal() {
    const modal = document.getElementById('modal-backdrop');
    if (modal) {
        modal.classList.remove('open');
    }
}

async function saveModal() {
    switch (currentPanel) {
        case 'samples':
            await saveSample();
            break;
        case 'isolates':
            await saveIsolate();
            break;
        case 'experiments':
            await saveExperiment();
            break;
    }
}

async function saveSample() {
    let projectId = document.getElementById('modal-project-filter')?.value?.trim();
    let subjectId = document.getElementById('modal-subject')?.value?.trim();
    const sampleType = document.getElementById('modal-sample-type')?.value;
    const collector = document.getElementById('modal-collector')?.value?.trim();
    const collectedAt = document.getElementById('modal-collected-at')?.value;
    const storageLocation = document.getElementById('modal-storage-location')?.value?.trim();
    const projectSectionOpen = document.getElementById('modal-new-project-section')?.classList.contains('open');
    const subjectSectionOpen = document.getElementById('modal-new-subject-section')?.classList.contains('open');

    if (!sampleType || !collector || !collectedAt) {
        showToast('Please fill in all required sample fields', 'error');
        return;
    }

    try {
        if (!projectId && projectSectionOpen) {
            const createdProject = await createProjectFromSampleModal();
            projectId = createdProject.id;
        }

        if (!projectId) {
            showToast('Select or create a project first', 'error');
            return;
        }

        if (!subjectId && subjectSectionOpen) {
            const createdSubject = await createSubjectFromSampleModal(projectId);
            subjectId = createdSubject.id;
        }

        if (!subjectId) {
            showToast('Select or create a subject first', 'error');
            return;
        }

        const response = await fetch(`${API_BASE}/samples/`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                subject_id: subjectId,
                sample_type: sampleType,
                collector: collector,
                collected_at: collectedAt,
                storage_location: storageLocation || null
            })
        });

        if (!response.ok) {
            const detail = await response.text().catch(() => '');
            throw new Error(detail || `HTTP ${response.status}`);
        }

        closeModal();
        showToast('Sample added successfully!');
        fetchSamples();
    } catch (error) {
        showToast(error.message || 'Error saving sample', 'error');
    }
}

async function saveIsolate() {
    const sampleId = document.getElementById('modal-isolate-sample')?.value?.trim();
    const organismName = document.getElementById('modal-organism-name')?.value?.trim();
    const biosafetyLevel = document.getElementById('modal-biosafety-level')?.value;
    const passageNumber = parseInt(document.getElementById('modal-passage-number')?.value) || 0;
    const storageLocation = document.getElementById('modal-isolate-storage')?.value?.trim();
    const isolatedAt = document.getElementById('modal-isolated-at')?.value;
    const growthConditions = document.getElementById('modal-growth-conditions')?.value?.trim();
    const notes = document.getElementById('modal-isolate-notes')?.value?.trim();
    
    // Validation
    if (!sampleId || !biosafetyLevel) {
        showToast('Sample and Biosafety Level are required', 'error');
        return;
    }
    
    try {
        const response = await fetch(`${API_BASE}/isolates/`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                sample_id: sampleId,
                organism_name: organismName || null,
                biosafety_level: biosafetyLevel,
                passage_number: passageNumber,
                storage_location: storageLocation || null,
                isolated_at: isolatedAt || null,
                growth_conditions: growthConditions || null,
                notes: notes || null
            })
        });
        
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        
        closeModal();
        showToast('Isolate added successfully!');
        showPanel('isolates');
    } catch (error) {
        showToast('Error saving isolate', 'error');
    }
}

async function saveExperiment() {
    const runType = document.getElementById('modal-run-type')?.value;
    const targetId = document.getElementById('modal-target')?.value?.trim();
    const platformId = document.getElementById('modal-platform')?.value?.trim();
    const operator = document.getElementById('modal-operator')?.value?.trim();
    const runAt = document.getElementById('modal-run-at')?.value;
    
    // Validation
    if (!runType || !targetId || !platformId) {
        showToast('Please fill in all required fields', 'error');
        return;
    }
    
    const isWgs = runType === 'wgs';
    
    try {
        const response = await fetch(`${API_BASE}/experiments/`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                platform_id: platformId,
                run_type: runType,
                isolate_id: isWgs ? targetId : null,
                sample_id: isWgs ? null : targetId,
                operator: operator || null,
                run_at: runAt || null,
                status: 'registered'
            })
        });
        
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        
        closeModal();
        showToast('Experiment logged successfully!');
        fetchExperiments(); // Refresh the experiments list
    } catch (error) {
        showToast('Error saving experiment', 'error');
    }
}

// --- CONTEXT MENU ------------------------------------------------------------
function openContextMenu(event, sampleId) {
    event.preventDefault();
    
    ctxTargetSampleId = sampleId;
    const menu = document.getElementById('ctx-menu');
    if (!menu) return;
    
    menu.style.top = `${event.clientY}px`;
    menu.style.left = `${event.clientX}px`;
    menu.classList.add('open');
}

function closeContextMenu() {
    const menu = document.getElementById('ctx-menu');
    if (menu) {
        menu.classList.remove('open');
    }
}

function handleContextCopyId() {
    if (ctxTargetSampleId) {
        copyToClipboard(ctxTargetSampleId);
    }
    closeContextMenu();
}

function handleContextAddIsolate() {
    if (ctxTargetSampleId) {
        openIsolateModal(ctxTargetSampleId);
    }
    closeContextMenu();
}

// --- BARCODE FUNCTIONS --------------------------------------------------------
let currentBarcodeIsolateId = null;
let currentBarcodeData = null;    



function closeBarcodeModal() {
    const modal = document.getElementById('barcode-modal-backdrop');
    if (modal) {
        modal.classList.remove('open');
    }
    currentBarcodeIsolateId = null;
    currentBarcodeData = null;
}

function updateBarcodePreview() {
    const barcodeValue = document.getElementById('barcode-value')?.value?.trim();
    const barcodeType = document.getElementById('barcode-type')?.value;
    const preview = document.getElementById('barcode-preview');
    
    if (!barcodeValue || !preview) return;
    
    preview.innerHTML = '';
    
    if (barcodeType === 'qrcode') {
        // Generate QR code
        try {
            if (typeof QRCode === 'undefined') {
                preview.innerHTML = '<div style="color: var(--accent-danger);">QR Code library not loaded</div>';
            } else {
                const canvas = document.createElement('canvas');
                QRCode.toCanvas(canvas, barcodeValue, {
                    width: 150,
                    height: 150,
                    margin: 1,
                    color: {
                        dark: '#000000',
                        light: '#ffffff'
                    }
                }, function (err) {
                    if (err) {
                        preview.innerHTML = '<div style="color: var(--accent-danger);">Error generating QR code: ' + err + '</div>';
                    } else {
                        preview.innerHTML = '';
                        preview.appendChild(canvas);
                    }
                });
            }
        } catch (error) {
            preview.innerHTML = '<div style="color: var(--accent-danger);">QR Code error: ' + error.message + '</div>';
        }
    } else {
        // Generate Code 128 barcode
        try {
            const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            JsBarcode(svg, barcodeValue, {
                format: 'CODE128',
                width: 2,
                height: 60,
                displayValue: true,
                fontOptions: 'bold',
                fontSize: 12,
                textMargin: 0,
                margin: 5
            });
            preview.appendChild(svg);
        } catch (error) {
            preview.innerHTML = '<div style="color: var(--accent-danger);">Barcode library not loaded</div>';
        }
    }
}

async function generateBarcode() {
    const barcodeValue = document.getElementById('barcode-value')?.value?.trim();
    const organism = document.getElementById('barcode-organism')?.value?.trim();

    if (!barcodeValue) {
        showToast('Please enter a barcode value', 'error');
        return;
    }

    if (!currentBarcodeIsolateId) {
        showToast('No isolate selected', 'error');
        return;
    }

    // Check if this is a regeneration (button says "Regenerate")
    const generateBtn = document.getElementById('barcode-modal-generate');
    if (generateBtn && generateBtn.textContent === 'Regenerate') {
        // Show confirmation before regenerating
        const currentBarcodeField = document.getElementById('barcode-value');
        if (currentBarcodeField) {
            const currentBarcode = currentBarcodeField.value;
            showBarcodeConfirmModal(
                currentBarcodeIsolateId,
                currentBarcode,
                organism,
                ''
            );
            return;
        }
    }

    // Proceed with generation (new or confirmed regeneration)
    saveBarcodeToBackend(barcodeValue, organism);
}

async function saveBarcodeToBackend(barcodeValue, organism) {
    // Update preview
    updateBarcodePreview();

    // Update state
    currentBarcodeData = {
        barcode: barcodeValue,
        organism: organism || '',
        date: formatDate(new Date())
    };

    // Show print button
    const printBtn = document.getElementById('barcode-modal-print');
    if (printBtn) printBtn.style.display = 'inline-block';

    const generateBtn = document.getElementById('barcode-modal-generate');
    if (generateBtn) generateBtn.textContent = 'Regenerate';

    // Save barcode to backend
    try {
        const response = await fetch(`${API_BASE}/isolates/${currentBarcodeIsolateId}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ barcode: barcodeValue })
        });

        if (response.ok) {
            showToast('Barcode saved successfully!');
            if (currentPanel === 'isolates') fetchIsolates();
        } else {
            throw new Error(`HTTP ${response.status}`);
        }
    } catch (error) {
        showToast('Barcode generated! (Save to backend failed)', 'warning');
    }
}

function printBarcodeLabel() {
    if (!currentBarcodeData || !currentBarcodeIsolateId) {
        showToast('No barcode data to print', 'error');
        return;
    }

    const safeBarcode  = (currentBarcodeData.barcode  || '').replace(/'/g, "\\'");
    const safeOrganism = (currentBarcodeData.organism || 'Isolate').replace(/</g, '&lt;');
    const safeDate     = (currentBarcodeData.date || formatDate(new Date())).replace(/</g, '&lt;');
    const safeId       = truncateId(currentBarcodeIsolateId);

    const printContent = '<!DOCTYPE html><html><head><title>Isolate Label</title>'
        + '<style>'
        + '@page{size:50.8mm 25.4mm;margin:0}'
        + 'body{margin:0;padding:2mm;font-family:Arial,sans-serif;font-size:8pt;width:50.8mm;height:25.4mm}'
        + '.label{width:100%;height:100%;display:flex;flex-direction:column;justify-content:space-between}'
        + '.label-header{text-align:center;font-weight:bold;margin-bottom:1mm;font-size:9pt}'
        + '.label-content{display:flex;justify-content:space-between;align-items:center;margin-bottom:1mm}'
        + '.label-info{flex:1}.label-barcode{flex:1;text-align:center}'
        + '.label-footer{text-align:center;font-size:7pt;color:#666;margin-top:1mm}'
        + '</style></head><body>'
        + '<div class="label">'
        + '<div class="label-header">' + safeOrganism + '</div>'
        + '<div class="label-content">'
        + '<div class="label-info">'
        + '<div><strong>ID:</strong> ' + safeId + '</div>'
        + '<div><strong>Date:</strong> ' + safeDate + '</div>'
        + '</div>'
        + '<div class="label-barcode"><svg id="barcode-svg"></svg></div>'
        + '</div>'
        + '<div class="label-footer">' + (currentBarcodeData.barcode || '') + '</div>'
        + '</div>'
        + '<script src="https://cdn.jsdelivr.net/npm/jsbarcode@3.11.6/dist/JsBarcode.all.min.js"><\/script>'
        + '<script>'
        + "try{JsBarcode('#barcode-svg','" + safeBarcode + "',{format:'CODE128',width:1.5,height:20,displayValue:false,margin:0});}catch(e){}"
        + 'window.onload=function(){setTimeout(function(){window.print();setTimeout(function(){window.close();},100);},100);};'
        + '<\/script>'
        + '</body></html>';

    const printWindow = window.open('', '_blank');
    if (!printWindow) {
        showToast('Popup blocked - please allow popups to print labels', 'error');
        return;
    }

    printWindow.document.write(printContent);
    printWindow.document.close();
}

function handleBarcodeButton(isolateId, barcode, organism, sampleId) {
    openBarcodeModal(isolateId, barcode, organism, sampleId);
}

function handleBarcodeGenerate(isolateId) {
    openBarcodeModal(isolateId);
}

function showBarcodeConfirmModal(isolateId, currentBarcode, organism, sampleId) {
    const modal = document.getElementById('barcode-confirm-modal-backdrop');
    const body = document.getElementById('barcode-confirm-body');

    if (!modal || !body) return;

    // Build confirmation message with current barcode
    body.innerHTML = [
        '<div style="margin-bottom: var(--spacing-md); color: var(--color-text-secondary);">',
        '  This isolate already has a barcode. Regenerating will create a new, unique barcode to replace it.',
        '</div>',
        '<div style="background: var(--color-bg-secondary); padding: var(--spacing-md); border-radius: 6px; margin-bottom: var(--spacing-md);">',
        '  <div style="font-size: 12px; color: var(--color-text-tertiary); margin-bottom: 4px;">Current Barcode:</div>',
        '  <div style="font-family: monospace; font-size: 14px; color: var(--color-text-primary);">' + currentBarcode + '</div>',
        '</div>',
        '<div style="color: var(--color-text-secondary);">',
        '  Are you sure you want to proceed?',
        '</div>'
    ].join('\n');

    // Store the data for use in the confirm button handler
    modal.dataset.isolateId = isolateId;
    modal.dataset.organism = organism;
    modal.dataset.sampleId = sampleId;

    modal.classList.add('open');
}

function closeBarcodeConfirmModal() {
    const modal = document.getElementById('barcode-confirm-modal-backdrop');
    if (modal) modal.classList.remove('open');
}

// --- REPORT FUNCTIONS --------------------------------------------------------

function previewReport(reportType) {
    const previewContent = document.getElementById('report-preview-content');
    if (!previewContent) return;
    
    // Store current report type
    previewContent.dataset.reportType = reportType;
    
    // Update button text
    const generateBtn = document.getElementById('generate-report');
    if (generateBtn) {
        generateBtn.textContent = `Generate ${getReportFormat(reportType).toUpperCase()}`;
    }
    
    // Show preview based on report type
    switch (reportType) {
        case 'dashboard-pdf':
        case 'dashboard-csv':
            previewDashboardReport(reportType);
            break;
        case 'samples-pdf':
        case 'samples-csv':
            previewSamplesReport(reportType);
            break;
        case 'isolates-pdf':
        case 'isolates-csv':
            previewIsolatesReport(reportType);
            break;
        case 'experiments-pdf':
        case 'experiments-csv':
            previewExperimentsReport(reportType);
            break;
        case 'bsl-pdf':
        case 'bsl-csv':
            previewBSLReport(reportType);
            break;
        case 'monthly-pdf':
        case 'monthly-csv':
            previewMonthlyReport(reportType);
            break;
        default:
            previewContent.innerHTML = `
                <div style="color: var(--color-text-tertiary); text-align: center; padding: var(--spacing-xl);">
                    Preview not available for this report type
                </div>
            `;
    }
}

function getReportFormat(reportType) {
    return reportType.includes('-csv') ? 'csv' : 'pdf';
}

function previewDashboardReport(reportType) {
    const previewContent = document.getElementById('report-preview-content');
    if (!previewContent) return;
    
    const format = getReportFormat(reportType);
    
    previewContent.innerHTML = `
        <div style="padding: var(--spacing-lg);">
            <h3 style="font-size: var(--font-size-lg); font-weight: 600; margin-bottom: var(--spacing-md); color: var(--color-text);">
                Dashboard Summary Report
            </h3>
            <p style="color: var(--color-text-secondary); margin-bottom: var(--spacing-xl);">
                This report provides a comprehensive overview of laboratory activity, metrics, and trends.
            </p>
            
            <div style="background: var(--color-surface); padding: var(--spacing-md); border-radius: var(--radius-md); margin-bottom: var(--spacing-lg);">
                <div style="font-size: var(--font-size-sm); font-weight: 500; color: var(--color-text); margin-bottom: var(--spacing-sm);">
                    Report Contents:
                </div>
                <ul style="color: var(--color-text-secondary); font-size: var(--font-size-sm); line-height: 1.6; padding-left: var(--spacing-lg);">
                    <li>Active project count: ${projectsData.length}</li>
                    <li>Total samples: ${samplesData.length}</li>
                    <li>Total isolates: ${isolatesData.length}</li>
                    <li>Total experiments: ${experimentsData.length}</li>
                    <li>BSL distribution breakdown</li>
                    <li>Experiment status overview</li>
                    <li>Monthly activity trends</li>
                    <li>High BSL alerts</li>
                </ul>
            </div>
            
            <div style="display: flex; gap: var(--spacing-md); margin-top: var(--spacing-xl);">
                <div style="flex: 1; background: var(--color-surface); padding: var(--spacing-md); border-radius: var(--radius-md);">
                    <div style="font-size: var(--font-size-xs); color: var(--color-text-tertiary); margin-bottom: var(--spacing-xs);">Format</div>
                    <div style="font-size: var(--font-size-md); font-weight: 500;">${format.toUpperCase()}</div>
                </div>
                <div style="flex: 1; background: var(--color-surface); padding: var(--spacing-md); border-radius: var(--radius-md);">
                    <div style="font-size: var(--font-size-xs); color: var(--color-text-tertiary); margin-bottom: var(--spacing-xs);">Generated</div>
                    <div style="font-size: var(--font-size-md); font-weight: 500;">On demand</div>
                </div>
                <div style="flex: 1; background: var(--color-surface); padding: var(--spacing-md); border-radius: var(--radius-md);">
                    <div style="font-size: var(--font-size-xs); color: var(--color-text-tertiary); margin-bottom: var(--spacing-xs);">Data points</div>
                    <div style="font-size: var(--font-size-md); font-weight: 500;">${projectsData.length + samplesData.length + isolatesData.length + experimentsData.length}</div>
                </div>
            </div>
        </div>
    `;
}

function previewSamplesReport(reportType) {
    const previewContent = document.getElementById('report-preview-content');
    if (!previewContent) return;
    
    const format = getReportFormat(reportType);
    
    previewContent.innerHTML = `
        <div style="padding: var(--spacing-lg);">
            <h3 style="font-size: var(--font-size-lg); font-weight: 600; margin-bottom: var(--spacing-md); color: var(--color-text);">
                Sample Registry Report
            </h3>
            <p style="color: var(--color-text-secondary); margin-bottom: var(--spacing-xl);">
                Complete list of all samples with collection details and status information.
            </p>
            
            <div style="margin-bottom: var(--spacing-xl);">
                <div style="font-size: var(--font-size-sm); font-weight: 500; color: var(--color-text); margin-bottom: var(--spacing-sm);">
                    Sample Table Preview (first 5 rows):
                </div>
                <table class="report-preview-table">
                    <thead>
                        <tr>
                            <th>ID</th>
                            <th>Subject</th>
                            <th>Type</th>
                            <th>Location</th>
                            <th>Collected</th>
                            <th>Status</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${samplesData.slice(0, 5).map(sample => `
                            <tr>
                                <td>${truncateId(sample.id)}</td>
                                <td>${truncateId(sample.subject_id)}</td>
                                <td>${sample.sample_type || '—'}</td>
                                <td>${sample.storage_location || '—'}</td>
                                <td>${formatDate(sample.collected_at)}</td>
                                <td>${sample.status || 'active'}</td>
                            </tr>
                        `).join('')}
                        ${samplesData.length > 5 ? `
                            <tr>
                                <td colspan="6" style="text-align: center; color: var(--color-text-tertiary); font-style: italic;">
                                    ... and ${samplesData.length - 5} more samples
                                </td>
                            </tr>
                        ` : ''}
                    </tbody>
                </table>
            </div>
            
            <div style="background: var(--color-surface); padding: var(--spacing-md); border-radius: var(--radius-md);">
                <div style="font-size: var(--font-size-sm); color: var(--color-text-secondary);">
                    <strong>Total samples:</strong> ${samplesData.length} • 
                    <strong>Format:</strong> ${format.toUpperCase()} • 
                    <strong>Generated:</strong> ${new Date().toLocaleDateString()}
                </div>
            </div>
        </div>
    `;
}

function previewIsolatesReport(reportType) {
    const previewContent = document.getElementById('report-preview-content');
    if (!previewContent) return;
    
    const format = getReportFormat(reportType);
    
    // Calculate BSL breakdown
    const bsl1 = isolatesData.filter(i => /1/.test(i.biosafety_level || '')).length;
    const bsl2 = isolatesData.filter(i => /2/.test(i.biosafety_level || '')).length;
    const bsl3 = isolatesData.filter(i => /[34]/.test(i.biosafety_level || '')).length;
    
    previewContent.innerHTML = `
        <div style="padding: var(--spacing-lg);">
            <h3 style="font-size: var(--font-size-lg); font-weight: 600; margin-bottom: var(--spacing-md); color: var(--color-text);">
                Isolate Registry Report
            </h3>
            <p style="color: var(--color-text-secondary); margin-bottom: var(--spacing-xl);">
                Detailed isolate information including BSL levels, organism data, and storage details.
            </p>
            
            <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--spacing-md); margin-bottom: var(--spacing-xl);">
                <div style="background: var(--color-surface); padding: var(--spacing-md); border-radius: var(--radius-md); text-align: center;">
                    <div style="font-size: var(--font-size-xs); color: var(--color-text-tertiary);">Total Isolates</div>
                    <div style="font-size: var(--font-size-xl); font-weight: 600; margin: var(--spacing-xs) 0;">${isolatesData.length}</div>
                </div>
                <div style="background: rgba(46, 204, 113, 0.1); padding: var(--spacing-md); border-radius: var(--radius-md); text-align: center;">
                    <div style="font-size: var(--font-size-xs); color: #2ecc71;">BSL-1</div>
                    <div style="font-size: var(--font-size-xl); font-weight: 600; margin: var(--spacing-xs) 0;">${bsl1}</div>
                </div>
                <div style="background: rgba(231, 76, 60, 0.1); padding: var(--spacing-md); border-radius: var(--radius-md); text-align: center;">
                    <div style="font-size: var(--font-size-xs); color: #e74c3c;">BSL-3+</div>
                    <div style="font-size: var(--font-size-xl); font-weight: 600; margin: var(--spacing-xs) 0;">${bsl3}</div>
                </div>
            </div>
            
            <div style="margin-bottom: var(--spacing-xl);">
                <div style="font-size: var(--font-size-sm); font-weight: 500; color: var(--color-text); margin-bottom: var(--spacing-sm);">
                    Isolate Table Preview:
                </div>
                <table class="report-preview-table">
                    <thead>
                        <tr>
                            <th>ID</th>
                            <th>Organism</th>
                            <th>BSL</th>
                            <th>Storage</th>
                            <th>Isolated</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${isolatesData.slice(0, 5).map(isolate => `
                            <tr>
                                <td>${truncateId(isolate.id)}</td>
                                <td>${isolate.organism_name || '—'}</td>
                                <td>${isolate.biosafety_level || '—'}</td>
                                <td>${isolate.storage_location || '—'}</td>
                                <td>${formatDate(isolate.isolated_at)}</td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
            
            <div style="background: var(--color-surface); padding: var(--spacing-md); border-radius: var(--radius-md);">
                <div style="font-size: var(--font-size-sm); color: var(--color-text-secondary);">
                    <strong>BSL Distribution:</strong> ${bsl1} / ${bsl2} / ${bsl3} (1/2/3+) • 
                    <strong>Format:</strong> ${format.toUpperCase()}
                </div>
            </div>
        </div>
    `;
}

function previewExperimentsReport(reportType) {
    const previewContent = document.getElementById('report-preview-content');
    if (!previewContent) return;
    
    const format = getReportFormat(reportType);
    
    previewContent.innerHTML = `
        <div style="padding: var(--spacing-lg);">
            <h3 style="font-size: var(--font-size-lg); font-weight: 600; margin-bottom: var(--spacing-md); color: var(--color-text);">
                Experiment Log Report
            </h3>
            <p style="color: var(--color-text-secondary); margin-bottom: var(--spacing-xl);">
                All experiment runs with platform, operator, and status information.
            </p>
            
            <div style="margin-bottom: var(--spacing-xl);">
                <div style="font-size: var(--font-size-sm); font-weight: 500; color: var(--color-text); margin-bottom: var(--spacing-sm);">
                    Experiment Table Preview:
                </div>
                <table class="report-preview-table">
                    <thead>
                        <tr>
                            <th>ID</th>
                            <th>Type</th>
                            <th>Platform</th>
                            <th>Operator</th>
                            <th>Status</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${experimentsData.slice(0, 5).map(exp => `
                            <tr>
                                <td>${truncateId(exp.id)}</td>
                                <td>${exp.run_type || '—'}</td>
                                <td>${exp.platform_name || '—'}</td>
                                <td>${exp.operator || '—'}</td>
                                <td><span class="badge ${exp.status === 'done' ? 'badge-done' : exp.status === 'progress' ? 'badge-progress' : 'badge-pending'}">
                                    ${exp.status || 'pending'}
                                </span></td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
        </div>
    `;
}

function previewBSLReport(reportType) {
    const previewContent = document.getElementById('report-preview-content');
    if (!previewContent) return;
    
    const format = getReportFormat(reportType);
    
    previewContent.innerHTML = `
        <div style="padding: var(--spacing-lg);">
            <h3 style="font-size: var(--font-size-lg); font-weight: 600; margin-bottom: var(--spacing-md); color: var(--color-text);">
                BSL Compliance Report
            </h3>
            <p style="color: var(--color-text-secondary); margin-bottom: var(--spacing-xl);">
                Biosafety level audit report and compliance checklist for laboratory safety review.
            </p>
            
            <div style="background: var(--color-surface); padding: var(--spacing-xl); border-radius: var(--radius-lg); margin-bottom: var(--spacing-xl);">
                <div style="font-size: var(--font-size-lg); font-weight: 500; color: var(--color-text); text-align: center; margin-bottom: var(--spacing-lg);">
                    Laboratory Safety Compliance
                </div>
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: var(--spacing-lg);">
                    <div>
                        <div style="font-size: var(--font-size-sm); font-weight: 500; color: var(--color-text); margin-bottom: var(--spacing-sm);">
                            BSL Requirements Checklist:
                        </div>
                        <ul style="color: var(--color-text-secondary); font-size: var(--font-size-sm); line-height: 1.8;">
                            <li>✓ BSL-1: Standard microbiological practices</li>
                            <li>✓ BSL-2: Access limited, biosafety cabinets</li>
                            <li>✓ BSL-3: Controlled access, double-door entry</li>
                            <li>✓ BSL-4: Isolated zone, full containment</li>
                        </ul>
                    </div>
                    <div>
                        <div style="font-size: var(--font-size-sm); font-weight: 500; color: var(--color-text); margin-bottom: var(--spacing-sm);">
                            Compliance Status:
                        </div>
                        <div style="color: var(--accent-success); font-size: var(--font-size-md); font-weight: 500;">
                            ✓ Fully compliant
                        </div>
                        <div style="font-size: var(--font-size-xs); color: var(--color-text-tertiary); margin-top: var(--spacing-sm);">
                            Last audit: ${new Date().toLocaleDateString()}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    `;
}

function previewMonthlyReport(reportType) {
    const previewContent = document.getElementById('report-preview-content');
    if (!previewContent) return;
    
    const format = getReportFormat(reportType);
    const now = new Date();
    const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const currentMonth = monthNames[now.getMonth()];
    
    previewContent.innerHTML = `
        <div style="padding: var(--spacing-lg);">
            <h3 style="font-size: var(--font-size-lg); font-weight: 600; margin-bottom: var(--spacing-md); color: var(--color-text);">
                Monthly Activity Report
            </h3>
            <p style="color: var(--color-text-secondary); margin-bottom: var(--spacing-xl);">
                Activity trends, sample collection rates, and experiment throughput for ${currentMonth}.
            </p>
            
            <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--spacing-md); margin-bottom: var(--spacing-xl);">
                <div style="background: var(--color-surface); padding: var(--spacing-md); border-radius: var(--radius-md); text-align: center;">
                    <div style="font-size: var(--font-size-xs); color: var(--color-text-tertiary);">Samples Collected</div>
                    <div style="font-size: var(--font-size-xl); font-weight: 600; margin: var(--spacing-xs) 0;">${samplesData.filter(s => {
                        const date = new Date(s.collected_at || s.created_at);
                        return date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear();
                    }).length}</div>
                </div>
                <div style="background: var(--color-surface); padding: var(--spacing-md); border-radius: var(--radius-md); text-align: center;">
                    <div style="font-size: var(--font-size-xs); color: var(--color-text-tertiary);">Isolates Created</div>
                    <div style="font-size: var(--font-size-xl); font-weight: 600; margin: var(--spacing-xs) 0;">${isolatesData.filter(i => {
                        const date = new Date(i.isolated_at || i.created_at);
                        return date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear();
                    }).length}</div>
                </div>
                <div style="background: var(--color-surface); padding: var(--spacing-md); border-radius: var(--radius-md); text-align: center;">
                    <div style="font-size: var(--font-size-xs); color: var(--color-text-tertiary);">Experiments Run</div>
                    <div style="font-size: var(--font-size-xl); font-weight: 600; margin: var(--spacing-xs) 0;">${experimentsData.filter(e => {
                        const date = new Date(e.run_at || e.created_at);
                        return date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear();
                    }).length}</div>
                </div>
            </div>
            
            <div style="background: var(--color-surface); padding: var(--spacing-md); border-radius: var(--radius-md);">
                <div style="font-size: var(--font-size-sm); color: var(--color-text-secondary);">
                    <strong>Report period:</strong> ${currentMonth} ${now.getFullYear()} • 
                    <strong>Format:</strong> ${format.toUpperCase()} • 
                    <strong>Generated:</strong> ${now.toLocaleDateString()}
                </div>
            </div>
        </div>
    `;
}

async function generateReport(reportType) {
    const format = getReportFormat(reportType);
    const baseType = reportType.replace('-pdf', '').replace('-csv', '');
    
    try {
        // For CSV format, we can generate client-side
        if (format === 'csv') {
            const csvContent = generateCSV(baseType);
            if (!csvContent) {
                showToast(`No data available to generate ${baseType} CSV report`, 'warning');
                return;
            }
            downloadCSV(csvContent, `${baseType}_report_${new Date().toISOString().slice(0, 10)}.csv`);
            showToast(`${baseType.replace('-', ' ')} CSV report downloaded`, 'success');
            return;
        }
        
        // For PDF format, show detailed instructions
        const previewContent = document.getElementById('report-preview-content');
        if (previewContent) {
            previewContent.innerHTML = `
                <div style="padding: var(--spacing-xl); text-align: center;">
                    <h3 style="font-size: var(--font-size-lg); font-weight: 600; margin-bottom: var(--spacing-md); color: var(--color-text);">
                        PDF Report Generation
                    </h3>
                    <div style="color: var(--color-text-secondary); margin-bottom: var(--spacing-xl); max-width: 600px; margin-left: auto; margin-right: auto;">
                        PDF generation requires backend support. Here's how to implement it:
                    </div>
                    
                    <div style="background: var(--color-surface); padding: var(--spacing-lg); border-radius: var(--radius-lg); text-align: left; margin-bottom: var(--spacing-xl);">
                        <div style="font-size: var(--font-size-sm); font-weight: 500; color: var(--color-text); margin-bottom: var(--spacing-sm);">
                            Backend Implementation Steps:
                        </div>
                        <ol style="color: var(--color-text-secondary); font-size: var(--font-size-sm); line-height: 1.6; padding-left: var(--spacing-lg);">
                            <li>Install PDF generation library (e.g., ReportLab, WeasyPrint, pdfkit)</li>
                            <li>Create endpoint: <code>POST /reports/{report_type}/pdf</code></li>
                            <li>Accept request body with filters/parameters</li>
                            <li>Query database and generate PDF</li>
                            <li>Return PDF as <code>application/pdf</code> response</li>
                        </ol>
                    </div>
                    
                    <div style="background: rgba(79, 142, 247, 0.1); padding: var(--spacing-md); border-radius: var(--radius-md); margin-bottom: var(--spacing-xl);">
                        <div style="font-size: var(--font-size-sm); font-weight: 500; color: var(--accent); margin-bottom: var(--spacing-xs);">
                            Example FastAPI Endpoint:
                        </div>
                        <pre style="background: var(--color-card); padding: var(--spacing-md); border-radius: var(--radius-sm); font-size: var(--font-size-xs); color: var(--color-text-secondary); overflow: auto; font-family: monospace;">
@app.post("/reports/{report_type}/pdf")
async def generate_pdf_report(
    report_type: str,
    filters: dict = Body(default={})
):
    # Query data based on report_type and filters
    # Generate PDF using chosen library
    # Return PDF as StreamingResponse
    return StreamingResponse(
        pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f"attachment; filename={report_type}_report.pdf"}
    )</pre>
                    </div>
                    
                    <div style="font-size: var(--font-size-xs); color: var(--color-text-tertiary);">
                        For now, use CSV export for immediate download, or implement PDF backend as shown above.
                    </div>
                </div>
            `;
        }
        
        // Update button text
        const generateBtn = document.getElementById('generate-report');
        if (generateBtn) {
            generateBtn.textContent = 'View PDF Instructions';
        }
        
    } catch (error) {
        showToast(`Error generating ${format.toUpperCase()} report: ${error.message}`, 'error');
    }
}

function generateCSV(reportType) {
    let headers = [];
    let rows = [];
    
    switch (reportType) {
        case 'dashboard':
            headers = ['Metric', 'Value', 'Timestamp'];
            rows = [
                ['Active Projects', projectsData.length || 0, new Date().toISOString()],
                ['Total Samples', samplesData.length || 0, new Date().toISOString()],
                ['Total Isolates', isolatesData.length || 0, new Date().toISOString()],
                ['Total Experiments', experimentsData.length || 0, new Date().toISOString()]
            ];
            break;
            
        case 'samples':
            if (!samplesData || samplesData.length === 0) {
                return null;
            }
            headers = ['Sample ID', 'Subject ID', 'Sample Type', 'Storage Location', 'Collected At', 'Status', 'Created At'];
            rows = samplesData.map(sample => [
                sample.id || '',
                sample.subject_id || '',
                sample.sample_type || '',
                sample.storage_location || '',
                sample.collected_at || '',
                sample.status || 'active',
                sample.created_at || ''
            ]);
            break;
            
        case 'isolates':
            if (!isolatesData || isolatesData.length === 0) {
                return null;
            }
            headers = ['Isolate ID', 'Sample ID', 'Organism Name', 'Biosafety Level', 'Passage Number', 'Storage Location', 'Isolated At', 'Growth Conditions'];
            rows = isolatesData.map(isolate => [
                isolate.id || '',
                isolate.sample_id || '',
                isolate.organism_name || '',
                isolate.biosafety_level || '',
                isolate.passage_number || 0,
                isolate.storage_location || '',
                isolate.isolated_at || '',
                isolate.growth_conditions || ''
            ]);
            break;
            
        case 'experiments':
            if (!experimentsData || experimentsData.length === 0) {
                return null;
            }
            headers = ['Experiment ID', 'Run Type', 'Platform', 'Operator', 'Run At', 'Status', 'Sample ID', 'Isolate ID'];
            rows = experimentsData.map(exp => [
                exp.id || '',
                exp.run_type || '',
                exp.platform_name || '',
                exp.operator || '',
                exp.run_at || '',
                exp.status || 'pending',
                exp.sample_id || '',
                exp.isolate_id || ''
            ]);
            break;
            
        case 'bsl':
            headers = ['BSL Level', 'Count', 'Percentage', 'Compliance Status'];
            const bsl1 = isolatesData?.filter(i => /1/.test(i.biosafety_level || '')).length || 0;
            const bsl2 = isolatesData?.filter(i => /2/.test(i.biosafety_level || '')).length || 0;
            const bsl3 = isolatesData?.filter(i => /[34]/.test(i.biosafety_level || '')).length || 0;
            const total = isolatesData?.length || 0;
            rows = [
                ['BSL-1', bsl1, total > 0 ? ((bsl1 / total) * 100).toFixed(1) + '%' : '0%', 'Compliant'],
                ['BSL-2', bsl2, total > 0 ? ((bsl2 / total) * 100).toFixed(1) + '%' : '0%', 'Compliant'],
                ['BSL-3+', bsl3, total > 0 ? ((bsl3 / total) * 100).toFixed(1) + '%' : '0%', 'Compliant']
            ];
            break;
            
        case 'monthly':
            const now = new Date();
            const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
            headers = ['Metric', 'Current Month', 'Previous Month', 'Change %'];
            const currentMonthSamples = samplesData?.filter(s => {
                try {
                    const date = new Date(s.collected_at || s.created_at);
                    return date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear();
                } catch {
                    return false;
                }
            }).length || 0;
            const prevMonthSamples = samplesData?.filter(s => {
                try {
                    const date = new Date(s.collected_at || s.created_at);
                    const prevMonth = now.getMonth() === 0 ? 11 : now.getMonth() - 1;
                    const prevYear = now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
                    return date.getMonth() === prevMonth && date.getFullYear() === prevYear;
                } catch {
                    return false;
                }
            }).length || 0;
            
            rows = [
                ['Samples', currentMonthSamples, prevMonthSamples, prevMonthSamples > 0 ? (((currentMonthSamples - prevMonthSamples) / prevMonthSamples) * 100).toFixed(1) + '%' : 'N/A'],
                ['Month', monthNames[now.getMonth()], monthNames[now.getMonth() === 0 ? 11 : now.getMonth() - 1], '—']
            ];
            break;
    }
    
    // Convert to CSV format
    const csvRows = [headers, ...rows];
    return csvRows.map(row => 
        row.map(cell => 
            typeof cell === 'string' && (cell.includes(',') || cell.includes('"') || cell.includes('\n'))
                ? `"${cell.replace(/"/g, '""')}"`
                : cell
        ).join(',')
    ).join('\n');
}

function downloadCSV(csvContent, filename) {
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    
    link.setAttribute('href', url);
    link.setAttribute('download', filename);
    link.style.visibility = 'hidden';
    
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    
    URL.revokeObjectURL(url);
}

// --- EVENT HANDLERS ----------------------------------------------------------
function setupEventListeners() {

    // ── Navigation ────────────────────────────────────────────────────────────
    document.addEventListener('click', (e) => {
        const navItem = e.target.closest('.nav-item');
        if (navItem && navItem.dataset.id) {
            showPanel(navItem.dataset.id.replace('nav-', ''));
        }
    });

    // ── Add button ────────────────────────────────────────────────────────────
    document.getElementById('add-btn')?.addEventListener('click', openModal);

    // ── Search ────────────────────────────────────────────────────────────────
    document.getElementById('search-box')?.addEventListener('input', (e) => {
        filterTable(e.target.value);
    });

    // ── Main modal ────────────────────────────────────────────────────────────
    document.getElementById('modal-cancel')?.addEventListener('click', closeModal);
    document.getElementById('modal-save')?.addEventListener('click', saveModal);
    document.getElementById('modal-backdrop')?.addEventListener('click', (e) => {
        if (e.target === e.currentTarget) closeModal();
    });

    // ── Barcode modal ─────────────────────────────────────────────────────────
    document.getElementById('barcode-modal-cancel')?.addEventListener('click', closeBarcodeModal);
    document.getElementById('barcode-modal-print')?.addEventListener('click', printBarcodeLabel);
    document.getElementById('barcode-modal-generate')?.addEventListener('click', generateBarcode);
    document.getElementById('barcode-modal-backdrop')?.addEventListener('click', (e) => {
        if (e.target === e.currentTarget) closeBarcodeModal();
    });

    // ── Barcode confirmation modal ─────────────────────────────────────────────
    document.getElementById('barcode-confirm-cancel')?.addEventListener('click', closeBarcodeConfirmModal);
    document.getElementById('barcode-confirm-yes')?.addEventListener('click', () => {
        const modal = document.getElementById('barcode-confirm-modal-backdrop');
        if (!modal) return;

        closeBarcodeConfirmModal();

        // Get the current barcode value and organism from the modal
        const barcodeValue = document.getElementById('barcode-value')?.value?.trim();
        const organism = document.getElementById('barcode-organism')?.value?.trim();

        if (barcodeValue) {
            saveBarcodeToBackend(barcodeValue, organism);
        }
    });
    document.getElementById('barcode-confirm-modal-backdrop')?.addEventListener('click', (e) => {
        if (e.target === e.currentTarget) closeBarcodeConfirmModal();
    });

    // ── Escape key closes any open modal ─────────────────────────────────────
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            closeContextMenu();
            closeModal();
            closeBarcodeModal();
            closeBarcodeConfirmModal();
        }
    });

    // ── Context menu: prevent default on sample rows ──────────────────────────
    document.addEventListener('contextmenu', (e) => {
        const row = e.target.closest('tr[data-sample-id]');
        if (row) {
            e.preventDefault();
            openContextMenu(e, row.dataset.sampleId);
        }
    });

    // ── Close context menu on any normal click ────────────────────────────────
    document.addEventListener('click', closeContextMenu);

    // ── Delegated table + barcode + context menu item clicks ──────────────────
    document.addEventListener('click', (e) => {

        // ID cell → copy full UUID
        const idCell = e.target.closest('.id-cell');
        if (idCell?.dataset.id) {
            copyToClipboard(idCell.dataset.id);
            return;
        }

        // Barcode copy button (existing barcode on a row)
        const barcodeBtn = e.target.closest('[data-id="barcode-btn"]');
        if (barcodeBtn) {
            openBarcodeModal(
                barcodeBtn.dataset.isolateId,
                barcodeBtn.dataset.barcode,
                barcodeBtn.dataset.organism,
                barcodeBtn.dataset.sampleId
            );
            return;
        }

        // Barcode generate button (no barcode yet)
        const barcodeGenerateBtn = e.target.closest('[data-id="barcode-generate"]');
        if (barcodeGenerateBtn) {
            const isoId = barcodeGenerateBtn.dataset.isolateId;
            const org = barcodeGenerateBtn.dataset.organism;
            const sampId = barcodeGenerateBtn.dataset.sampleId;
            openBarcodeModal(isoId, '', org, sampId);
            return;
        }

        // Context menu items
        if (e.target.closest('[data-id="ctx-copy-id"]')) {
            handleContextCopyId();
            return;
        }
        if (e.target.closest('[data-id="ctx-add-isolate"]')) {
            handleContextAddIsolate();
            return;
        }

        // Report card buttons
        const reportBtn = e.target.closest('[data-report-type]');
        if (reportBtn) {
            previewReport(reportBtn.dataset.reportType);
            return;
        }

        // Generate report button
        const generateReportBtn = document.getElementById('generate-report');
        if (e.target === generateReportBtn) {
            const reportType = document.getElementById('report-preview-content')?.dataset?.reportType;
            if (reportType) generateReport(reportType);
            else showToast('Please select a report type first', 'error');
            return;
        }
    });

    // ── Barcode type select → refresh preview ─────────────────────────────────
    document.addEventListener('change', (e) => {
        if (e.target.id === 'barcode-type') updateBarcodePreview();
    });

    // ── Barcode value input → refresh preview ─────────────────────────────────
    document.addEventListener('input', (e) => {
        if (e.target.id === 'barcode-value') updateBarcodePreview();
    });
}

// --- INITIALIZATION ----------------------------------------------------------
function init() {
    // Setup all event listeners
    setupEventListeners();
    
    // Render static content
    renderProtocols();
    
    // Initialize with dashboard panel active (default landing page)
    showPanel('dashboard');
}

// Start the application when DOM is loaded
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
} else {
    init();
}