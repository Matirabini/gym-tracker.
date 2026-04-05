// =============================================
// GymTracker - AI Integration (Anthropic API)
// =============================================

async function getWeeklyFeedback(weekOffset = 0) {
  const settings = getSettings();
  if (!settings.apiKey) {
    throw new Error('No hay API key configurada. Ve a Ajustes y agrega tu API key de Anthropic.');
  }

  const weekWorkouts = getWorkoutsForWeek(weekOffset);
  const allPRs = getAllPRs();
  const recs = getWeightRecommendations();

  if (!weekWorkouts.length) {
    throw new Error('No hay entrenamientos registrados para esta semana.');
  }

  const weekLabel = weekOffset === 0 ? 'esta semana' : weekOffset === 1 ? 'la semana pasada' : `hace ${weekOffset} semanas`;

  // Build workout summary for the AI
  const workoutSummary = weekWorkouts.map(w => {
    const exerciseDetails = w.exercises.map(ex => {
      const validSets = ex.sets.filter(s => parseFloat(s.weight) > 0 && parseInt(s.reps) > 0);
      if (!validSets.length) return null;
      const setsStr = validSets.map(s => `${s.weight}kg x${s.reps}reps`).join(', ');
      const vol = validSets.reduce((acc, s) => acc + parseFloat(s.weight) * parseInt(s.reps), 0);
      const best1rm = Math.max(...validSets.map(s => estimate1RM(parseFloat(s.weight), parseInt(s.reps))));
      return `    - ${ex.name}: ${setsStr} (Volumen: ${Math.round(vol)}kg, 1RM est: ${best1rm}kg)`;
    }).filter(Boolean).join('\n');
    return `📅 ${w.date} — ${w.name || 'Entrenamiento'}:\n${exerciseDetails}${w.notes ? `\n    Notas: ${w.notes}` : ''}`;
  }).join('\n\n');

  // PR summary
  const prSummary = Object.entries(allPRs)
    .map(([ex, pr]) => `${ex}: ${pr.weight}kg x${pr.reps}reps (1RM est: ${pr.estimated1rm}kg, logrado el ${pr.date})`)
    .join('\n');

  // Recommendations
  const recSummary = Object.entries(recs)
    .map(([ex, r]) => r.action === 'up'
      ? `${ex}: subir de ${r.current}kg a ${r.recommended}kg`
      : `${ex}: mantener ${r.current}kg`)
    .join('\n');

  const prompt = `Eres un coach de fitness experto y motivador. Analiza los entrenamientos de esta persona y da un feedback detallado, específico y motivador en español.

## ENTRENAMIENTOS DE ${weekLabel.toUpperCase()}:
${workoutSummary}

## RECORDS PERSONALES ACTUALES:
${prSummary || 'Sin records aún'}

## RECOMENDACIONES DE PESO (próximo entrenamiento):
${recSummary || 'Sin recomendaciones aún'}

Por favor proporciona un análisis completo con estas secciones:

### 📊 Resumen de la semana
[Cuántos entrenamientos, días de descanso, grupos musculares trabajados]

### 💪 Puntos fuertes
[Qué hizo bien esta persona, progreso notable, consistencia]

### 📈 Progreso destacado
[Ejercicios donde mejoró peso/reps/volumen respecto a sus récords]

### ⚠️ Áreas de mejora
[Aspectos técnicos, volumen, descanso, balance muscular]

### 🎯 Objetivos para la próxima semana
[3-5 metas específicas y alcanzables]

### 💡 Recomendación de pesos
[Confirma o ajusta los pesos recomendados con explicación del porqué]

### 🔥 Mensaje motivacional
[Mensaje corto y potente para mantener la motivación]

Sé específico con los números. Analiza patrones. Habla directamente a la persona usando "tú".`;

  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': settings.apiKey,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true'
    },
    body: JSON.stringify({
      model: settings.model || 'claude-sonnet-4-6',
      max_tokens: 1500,
      messages: [{ role: 'user', content: prompt }]
    })
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    if (response.status === 401) throw new Error('API key inválida. Verifica tu key en Ajustes.');
    if (response.status === 429) throw new Error('Límite de requests alcanzado. Intenta en un momento.');
    throw new Error(err.error?.message || `Error ${response.status} de la API.`);
  }

  const result = await response.json();
  return result.content[0].text;
}

/** Format markdown-like text from AI into styled HTML */
function formatAIResponse(text) {
  return text
    .replace(/^### (.+)$/gm, '<h3>$1</h3>')
    .replace(/^## (.+)$/gm, '<h3>$1</h3>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/^- (.+)$/gm, '<li>$1</li>')
    .replace(/((<li>.*<\/li>\n?)+)/gs, '<ul>$1</ul>')
    .replace(/\n\n/g, '</p><p>')
    .replace(/\n/g, '<br>')
    .replace(/^/, '<p>')
    .replace(/$/, '</p>');
}
