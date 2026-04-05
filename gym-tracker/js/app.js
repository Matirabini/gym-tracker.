// =============================================
// GymTracker Pro - Main Application
// =============================================

let progressChart = null;

// ---- INIT ----

document.addEventListener('DOMContentLoaded', () => {
  initNav();
  initDateFields();
  initLogWorkout();
  initProgress();
  initAICoach();
  initSettings();
  renderDashboard();
  renderHistory();
});

// ---- NAVIGATION ----

function initNav() {
  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab;
      switchTab(tab);
    });
  });
}

function switchTab(tab) {
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
  document.querySelectorAll('.tab-section').forEach(s => s.classList.remove('active'));

  const btn = document.querySelector(`.nav-btn[data-tab="${tab}"]`);
  const section = document.getElementById(`tab-${tab}`);

  if (btn) btn.classList.add('active');
  if (section) section.classList.add('active');

  if (tab === 'progress') renderProgressTab();
  if (tab === 'history') renderHistory();
  if (tab === 'dashboard') renderDashboard();
  if (tab === 'ai-coach') renderAIHistory();
}

// ---- DATE ----

function initDateFields() {
  const today = new Date().toISOString().split('T')[0];
  document.getElementById('workout-date').value = today;
  document.getElementById('today-date').textContent = formatDateDisplay(today);
}

function formatDateDisplay(isoDate) {
  const d = new Date(isoDate + 'T00:00:00');
  return d.toLocaleDateString('es-ES', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
}

function formatDateShort(isoDate) {
  const d = new Date(isoDate + 'T00:00:00');
  return d.toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' });
}

// ---- DASHBOARD ----

function renderDashboard() {
  const stats = getStats();
  document.getElementById('stat-total-workouts').textContent = stats.total;
  document.getElementById('stat-week-workouts').textContent = stats.weekWorkouts;
  document.getElementById('stat-prs').textContent = stats.prCount;
  document.getElementById('stat-streak').textContent = stats.streak;

  renderLastWorkout();
  renderWeightRecommendations();
  renderPRTable();
}

function renderLastWorkout() {
  const workouts = getAllWorkouts();
  const el = document.getElementById('last-workout-summary');

  if (!workouts.length) {
    el.innerHTML = '<p class="empty-state">No hay entrenamientos aún. ¡Empieza registrando uno!</p>';
    return;
  }

  const last = workouts[0];
  const exerciseRows = last.exercises
    .filter(ex => ex.name.trim() && ex.sets.length)
    .map(ex => {
      const valid = ex.sets.filter(s => parseFloat(s.weight) > 0);
      if (!valid.length) return '';
      const maxW = Math.max(...valid.map(s => parseFloat(s.weight)));
      const totalVol = valid.reduce((a, s) => a + parseFloat(s.weight) * parseInt(s.reps || 0), 0);
      return `<div class="last-exercise-row">
        <span>${ex.name}</span>
        <span>${maxW}kg · ${valid.length} sets · Vol: ${Math.round(totalVol)}kg</span>
      </div>`;
    }).join('');

  el.innerHTML = `
    <div class="last-workout-name">${last.name || 'Entrenamiento'}</div>
    <div class="last-workout-date">${formatDateDisplay(last.date)}</div>
    <div class="last-workout-exercises">${exerciseRows || '<span class="empty-state">Sin ejercicios</span>'}</div>
    ${last.notes ? `<p style="margin-top:10px;font-size:13px;color:var(--text-secondary);font-style:italic">"${last.notes}"</p>` : ''}
  `;
}

function renderWeightRecommendations() {
  const recs = getWeightRecommendations();
  const el = document.getElementById('weight-recommendations');

  if (!Object.keys(recs).length) {
    el.innerHTML = '<p class="empty-state">Los pesos recomendados aparecerán después de algunos entrenamientos.</p>';
    return;
  }

  el.innerHTML = Object.entries(recs).map(([name, r]) => `
    <div class="weight-rec-item">
      <span class="weight-rec-name">${name}</span>
      <span class="weight-rec-value">
        ${r.action === 'up'
          ? `<span class="up">▲ ${r.recommended}kg</span> <span style="color:var(--text-muted);font-size:12px">(actual: ${r.current}kg)</span>`
          : `<span class="same">${r.current}kg (mantener)</span>`}
      </span>
    </div>
  `).join('');
}

function renderPRTable() {
  const prs = getAllPRs();
  const el = document.getElementById('pr-table-container');

  if (!Object.keys(prs).length) {
    el.innerHTML = '<p class="empty-state">Sin records aún. Registra tu primer entrenamiento.</p>';
    return;
  }

  const rows = Object.entries(prs)
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([name, pr]) => `
      <tr>
        <td>${name}</td>
        <td><span class="pr-badge">🏆 ${pr.weight}kg × ${pr.reps} reps</span></td>
        <td>${Math.round(pr.estimated1rm)}kg</td>
        <td style="color:var(--text-muted);font-size:13px">${formatDateShort(pr.date)}</td>
      </tr>
    `).join('');

  el.innerHTML = `
    <table class="pr-table">
      <thead>
        <tr><th>Ejercicio</th><th>Mejor set</th><th>1RM estimado</th><th>Fecha</th></tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
  `;
}

// ---- LOG WORKOUT ----

function initLogWorkout() {
  document.getElementById('add-exercise-btn').addEventListener('click', addExerciseBlock);
  document.getElementById('save-workout-btn').addEventListener('click', handleSaveWorkout);

  // Add first exercise block by default
  addExerciseBlock();
}

function addExerciseBlock() {
  const template = document.getElementById('exercise-template');
  const clone = template.content.cloneNode(true);
  const block = clone.querySelector('.exercise-block');
  const id = Date.now().toString(36);
  block.dataset.exerciseId = id;

  // Remove exercise
  block.querySelector('.remove-exercise-btn').addEventListener('click', () => block.remove());

  // Add set button
  block.querySelector('.add-set-btn').addEventListener('click', () => addSetRow(block));

  // Exercise name input → show hint
  const nameInput = block.querySelector('.exercise-name-input');
  nameInput.addEventListener('blur', () => showExerciseHint(block, nameInput.value));

  document.getElementById('exercises-container').appendChild(clone);

  // Add first set
  addSetRow(block);
  nameInput.focus();
}

function addSetRow(exerciseBlock) {
  const template = document.getElementById('set-template');
  const clone = template.content.cloneNode(true);
  const row = clone.querySelector('.set-row');
  const container = exerciseBlock.querySelector('.sets-container');

  // Set number badge
  const existingSets = container.querySelectorAll('.set-row').length;
  row.querySelector('.set-number').textContent = existingSets + 1;

  // Remove set
  row.querySelector('.remove-set-btn').addEventListener('click', () => {
    row.remove();
    // Renumber remaining sets
    container.querySelectorAll('.set-row').forEach((r, i) => {
      r.querySelector('.set-number').textContent = i + 1;
    });
  });

  container.appendChild(clone);

  // Auto-fill weight from previous set
  const sets = container.querySelectorAll('.set-row');
  if (sets.length >= 2) {
    const prevWeight = sets[sets.length - 2].querySelector('.set-weight').value;
    if (prevWeight) sets[sets.length - 1].querySelector('.set-weight').value = prevWeight;
  }
}

function showExerciseHint(block, exerciseName) {
  const hintEl = block.querySelector('.exercise-hint');
  const name = exerciseName.trim();
  if (!name) { hintEl.classList.add('hidden'); return; }

  const recs = getWeightRecommendations();
  const rec = recs[name];

  if (rec) {
    hintEl.classList.remove('hidden');
    if (rec.action === 'up') {
      hintEl.classList.remove('warning');
      hintEl.textContent = `💡 Recomendado para hoy: ${rec.recommended}kg (subiste de ${rec.current}kg — ¡buen trabajo la última vez!)`;
    } else {
      hintEl.classList.add('warning');
      hintEl.textContent = `💡 Peso sugerido: ${rec.current}kg (intenta completar todos los sets antes de subir)`;
    }
  } else {
    hintEl.classList.add('hidden');
  }
}

function collectWorkoutData() {
  const date = document.getElementById('workout-date').value;
  const name = document.getElementById('workout-name').value.trim() || 'Entrenamiento';
  const notes = document.getElementById('workout-notes').value.trim();

  const exercises = [];
  document.querySelectorAll('.exercise-block').forEach(block => {
    const exName = block.querySelector('.exercise-name-input').value.trim();
    if (!exName) return;

    const sets = [];
    block.querySelectorAll('.set-row').forEach(row => {
      const weight = row.querySelector('.set-weight').value;
      const reps = row.querySelector('.set-reps').value;
      if (weight || reps) {
        sets.push({ weight: parseFloat(weight) || 0, reps: parseInt(reps) || 0 });
      }
    });

    if (sets.length) exercises.push({ name: exName, sets });
  });

  return { date, name, notes, exercises };
}

function handleSaveWorkout() {
  const data = collectWorkoutData();

  if (!data.exercises.length) {
    showToast('Agrega al menos un ejercicio con sets.', 'error');
    return;
  }

  if (!data.date) {
    showToast('Selecciona una fecha.', 'error');
    return;
  }

  const { newPRs } = saveWorkout(data);

  // Show PR notification
  if (newPRs.length) {
    const prText = newPRs.map(pr => `${pr.exercise}: ${pr.weight}kg × ${pr.reps} reps`).join(' | ');
    showPRBanner(`🏆 ¡NUEVO RÉCORD PERSONAL! ${prText}`);
  }

  showToast('¡Entrenamiento guardado!', 'success');

  // Reset form
  document.getElementById('exercises-container').innerHTML = '';
  document.getElementById('workout-name').value = '';
  document.getElementById('workout-notes').value = '';
  document.getElementById('workout-date').value = new Date().toISOString().split('T')[0];
  addExerciseBlock();

  // Refresh dashboard and history
  renderDashboard();
  renderHistory();

  // Switch to dashboard
  switchTab('dashboard');
}

// ---- HISTORY ----

function renderHistory() {
  const search = (document.getElementById('history-search')?.value || '').toLowerCase();
  let workouts = getAllWorkouts();

  if (search) {
    workouts = workouts.filter(w =>
      w.name?.toLowerCase().includes(search) ||
      w.exercises?.some(ex => ex.name.toLowerCase().includes(search))
    );
  }

  const el = document.getElementById('history-list');
  if (!workouts.length) {
    el.innerHTML = '<p class="empty-state">No hay entrenamientos para mostrar.</p>';
    return;
  }

  const prs = getAllPRs();

  el.innerHTML = workouts.map(w => {
    const chips = (w.exercises || []).map(ex => {
      const isPR = prs[ex.name] && w.date === prs[ex.name].date;
      return `<span class="exercise-chip${isPR ? ' pr' : ''}">${isPR ? '🏆 ' : ''}${ex.name}</span>`;
    }).join('');

    const totalVol = (w.exercises || []).reduce((acc, ex) =>
      acc + (ex.sets || []).reduce((a, s) => a + (parseFloat(s.weight) || 0) * (parseInt(s.reps) || 0), 0), 0);

    return `
      <div class="workout-history-item">
        <div class="history-item-header">
          <div>
            <div class="history-item-title">${w.name || 'Entrenamiento'}</div>
            <div class="history-item-date">${formatDateDisplay(w.date)} · ${w.exercises?.length || 0} ejercicios · Vol: ${Math.round(totalVol)}kg</div>
          </div>
          <button class="delete-workout-btn" data-id="${w.id}" title="Eliminar entrenamiento">🗑</button>
        </div>
        <div class="exercise-chips">${chips}</div>
        ${w.notes ? `<p style="font-size:13px;color:var(--text-secondary);font-style:italic;margin-top:6px">"${w.notes}"</p>` : ''}
      </div>
    `;
  }).join('');

  // Delete buttons
  el.querySelectorAll('.delete-workout-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (confirm('¿Eliminar este entrenamiento?')) {
        deleteWorkout(btn.dataset.id);
        renderHistory();
        renderDashboard();
        showToast('Entrenamiento eliminado.', 'info');
      }
    });
  });

  // Search listener
  const searchInput = document.getElementById('history-search');
  if (searchInput && !searchInput._hasListener) {
    searchInput._hasListener = true;
    searchInput.addEventListener('input', renderHistory);
  }
}

// ---- PROGRESS ----

function initProgress() {
  document.getElementById('progress-exercise-select').addEventListener('change', renderProgressChart);
  document.getElementById('progress-metric-select').addEventListener('change', renderProgressChart);
}

function renderProgressTab() {
  const select = document.getElementById('progress-exercise-select');
  const names = getExerciseNames();

  const current = select.value;
  select.innerHTML = '<option value="">-- Elige un ejercicio --</option>' +
    names.map(n => `<option value="${n}" ${n === current ? 'selected' : ''}>${n}</option>`).join('');

  if (current && names.includes(current)) renderProgressChart();
}

function renderProgressChart() {
  const exercise = document.getElementById('progress-exercise-select').value;
  const metric = document.getElementById('progress-metric-select').value;

  if (!exercise) return;

  const data = getProgressDataForExercise(exercise, metric);

  const metricLabels = {
    max_weight: 'Peso máximo (kg)',
    total_volume: 'Volumen total (kg)',
    estimated_1rm: '1RM estimado (kg)'
  };

  const labels = data.map(p => formatDateShort(p.date));
  const values = data.map(p => p.value);

  const ctx = document.getElementById('progress-chart').getContext('2d');

  if (progressChart) progressChart.destroy();

  progressChart = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [{
        label: metricLabels[metric],
        data: values,
        borderColor: '#6c63ff',
        backgroundColor: 'rgba(108, 99, 255, 0.1)',
        borderWidth: 2.5,
        pointBackgroundColor: '#6c63ff',
        pointRadius: 5,
        pointHoverRadius: 7,
        fill: true,
        tension: 0.35
      }]
    },
    options: {
      responsive: true,
      plugins: {
        legend: { labels: { color: '#94a3b8', font: { size: 13 } } },
        tooltip: {
          backgroundColor: '#20243a',
          borderColor: '#2d3354',
          borderWidth: 1,
          titleColor: '#f1f5f9',
          bodyColor: '#94a3b8',
          callbacks: {
            label: ctx => ` ${ctx.parsed.y} kg`
          }
        }
      },
      scales: {
        x: { ticks: { color: '#64748b' }, grid: { color: '#2d3354' } },
        y: { ticks: { color: '#64748b' }, grid: { color: '#2d3354' } }
      }
    }
  });

  renderExerciseStats(exercise, data, metric);
}

function renderExerciseStats(exercise, data, metric) {
  const el = document.getElementById('exercise-stats');
  if (!data.length) { el.innerHTML = '<p class="empty-state">Sin datos suficientes.</p>'; return; }

  const values = data.map(p => p.value);
  const max = Math.max(...values);
  const min = Math.min(...values);
  const last = values[values.length - 1];
  const first = values[0];
  const improvement = first > 0 ? (((last - first) / first) * 100).toFixed(1) : 0;
  const sessions = data.length;

  const pr = getAllPRs()[exercise];

  el.innerHTML = `
    <div class="ex-stat"><span class="ex-stat-value">${max}</span><span class="ex-stat-label">Máximo</span></div>
    <div class="ex-stat"><span class="ex-stat-value">${last}</span><span class="ex-stat-label">Último</span></div>
    <div class="ex-stat"><span class="ex-stat-value">${improvement > 0 ? '+' : ''}${improvement}%</span><span class="ex-stat-label">Mejora total</span></div>
    <div class="ex-stat"><span class="ex-stat-value">${sessions}</span><span class="ex-stat-label">Sesiones</span></div>
    ${pr ? `<div class="ex-stat"><span class="ex-stat-value">${Math.round(pr.estimated1rm)}kg</span><span class="ex-stat-label">1RM estimado</span></div>` : ''}
  `;
}

// ---- AI COACH ----

function initAICoach() {
  document.getElementById('get-feedback-btn').addEventListener('click', handleGetFeedback);
}

async function handleGetFeedback() {
  const weekSelect = document.getElementById('week-select');
  const weekOffset = weekSelect.value === 'current' ? 0 : weekSelect.value === 'last' ? 1 : 2;

  const outputEl = document.getElementById('ai-feedback-output');
  const thinkingEl = document.getElementById('ai-thinking');
  const contentEl = document.getElementById('ai-feedback-content');
  const btn = document.getElementById('get-feedback-btn');

  outputEl.classList.remove('hidden');
  thinkingEl.classList.remove('hidden');
  contentEl.innerHTML = '';
  btn.disabled = true;
  btn.textContent = '⏳ Analizando...';

  try {
    const feedback = await getWeeklyFeedback(weekOffset);
    thinkingEl.classList.add('hidden');

    const weekLabel = weekSelect.options[weekSelect.selectedIndex].text;
    contentEl.innerHTML = `
      <div style="margin-bottom:12px;font-size:13px;color:var(--text-secondary)">Análisis para: <strong>${weekLabel}</strong> · ${new Date().toLocaleString('es-ES')}</div>
      <div class="ai-feedback-text">${formatAIResponse(feedback)}</div>
    `;

    // Save to history
    saveAIAnalysis({
      weekLabel,
      weekOffset,
      feedback,
      date: new Date().toISOString()
    });

    renderAIHistory();
  } catch (err) {
    thinkingEl.classList.add('hidden');
    contentEl.innerHTML = `<div style="color:var(--red);padding:12px;background:rgba(239,68,68,0.1);border-radius:8px;border:1px solid rgba(239,68,68,0.2)">
      ⚠️ ${err.message}
    </div>`;
  } finally {
    btn.disabled = false;
    btn.textContent = '🤖 Obtener análisis IA';
  }
}

function renderAIHistory() {
  const analyses = getAllAIAnalyses();
  const el = document.getElementById('ai-history-list');

  if (!analyses.length) {
    el.innerHTML = '<p class="empty-state">No hay análisis guardados aún.</p>';
    return;
  }

  el.innerHTML = analyses.map((a, i) => {
    const preview = a.feedback.slice(0, 200).replace(/[#*]/g, '') + '...';
    return `
      <div class="ai-history-item">
        <div class="ai-history-meta">
          <span class="ai-history-date">${a.weekLabel} · ${new Date(a.date).toLocaleString('es-ES')}</span>
          <button class="expand-btn" data-idx="${i}">Ver completo</button>
        </div>
        <div class="ai-history-preview" id="ai-preview-${i}">${preview}</div>
        <div class="ai-feedback-text hidden" id="ai-full-${i}">${formatAIResponse(a.feedback)}</div>
      </div>
    `;
  }).join('');

  el.querySelectorAll('.expand-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = btn.dataset.idx;
      const preview = document.getElementById(`ai-preview-${idx}`);
      const full = document.getElementById(`ai-full-${idx}`);
      const isExpanded = !full.classList.contains('hidden');
      preview.classList.toggle('hidden', !isExpanded);
      full.classList.toggle('hidden', isExpanded);
      btn.textContent = isExpanded ? 'Ver completo' : 'Cerrar';
    });
  });
}

// ---- SETTINGS ----

function initSettings() {
  const settings = getSettings();

  document.getElementById('api-key-input').value = settings.apiKey || '';
  document.getElementById('model-select').value = settings.model || 'claude-sonnet-4-6';
  document.getElementById('upper-increment').value = settings.upperIncrement ?? 2.5;
  document.getElementById('lower-increment').value = settings.lowerIncrement ?? 5;

  document.getElementById('save-settings-btn').addEventListener('click', () => {
    saveSettings({
      apiKey: document.getElementById('api-key-input').value.trim(),
      model: document.getElementById('model-select').value
    });
    showToast('Ajustes guardados.', 'success');
  });

  document.getElementById('save-increments-btn').addEventListener('click', () => {
    saveSettings({
      upperIncrement: parseFloat(document.getElementById('upper-increment').value) || 2.5,
      lowerIncrement: parseFloat(document.getElementById('lower-increment').value) || 5
    });
    showToast('Incrementos guardados.', 'success');
    renderDashboard();
  });

  document.getElementById('toggle-api-key').addEventListener('click', () => {
    const input = document.getElementById('api-key-input');
    input.type = input.type === 'password' ? 'text' : 'password';
  });

  document.getElementById('clear-data-btn').addEventListener('click', () => {
    if (confirm('⚠️ Esto borrará TODOS tus datos (entrenamientos, PRs, análisis). ¿Estás seguro?')) {
      clearAllData();
      showToast('Todos los datos han sido borrados.', 'info');
      renderDashboard();
      renderHistory();
      renderAIHistory();
    }
  });
}

// ---- TOAST ----

let toastTimer = null;

function showToast(message, type = 'info') {
  const toast = document.getElementById('toast');
  toast.textContent = message;
  toast.className = `toast ${type}`;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.add('hidden'), 3500);
}

// ---- PR BANNER ----

function showPRBanner(message) {
  const banner = document.getElementById('pr-banner');
  document.getElementById('pr-banner-text').textContent = message;
  banner.classList.remove('hidden');
  setTimeout(() => banner.classList.add('hidden'), 8000);
}
