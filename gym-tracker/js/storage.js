// =============================================
// GymTracker - Storage Layer (localStorage)
// =============================================

const DB_KEY = 'gymtracker_data';

const defaultData = {
  workouts: [],
  personalRecords: {},   // { "Bench Press": { weight, reps, estimated1rm, date } }
  aiAnalyses: [],
  settings: {
    apiKey: '',
    model: 'claude-sonnet-4-6',
    upperIncrement: 2.5,
    lowerIncrement: 5.0,
  }
};

function loadData() {
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (!raw) return structuredClone(defaultData);
    const data = JSON.parse(raw);
    // Merge with defaults in case new keys were added
    return {
      ...defaultData,
      ...data,
      settings: { ...defaultData.settings, ...(data.settings || {}) }
    };
  } catch (e) {
    console.error('Error loading data:', e);
    return structuredClone(defaultData);
  }
}

function saveData(data) {
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(data));
  } catch (e) {
    console.error('Error saving data:', e);
  }
}

// --- Workouts ---

function getAllWorkouts() {
  return loadData().workouts.sort((a, b) => new Date(b.date) - new Date(a.date));
}

function getWorkoutById(id) {
  return loadData().workouts.find(w => w.id === id);
}

/**
 * Save a workout and update personal records.
 * Returns { workout, newPRs: [{ exercise, weight, reps, estimated1rm }] }
 */
function saveWorkout(workout) {
  const data = loadData();
  const newPRs = [];

  // Generate ID
  if (!workout.id) {
    workout.id = Date.now().toString(36) + Math.random().toString(36).slice(2);
  }

  // Check for personal records
  for (const exercise of workout.exercises) {
    const name = exercise.name.trim();
    if (!name) continue;
    for (const set of exercise.sets) {
      const w = parseFloat(set.weight) || 0;
      const r = parseInt(set.reps) || 0;
      if (w <= 0 || r <= 0) continue;

      const e1rm = estimate1RM(w, r);
      const current = data.personalRecords[name];

      if (!current || e1rm > current.estimated1rm) {
        data.personalRecords[name] = { weight: w, reps: r, estimated1rm: e1rm, date: workout.date };
        newPRs.push({ exercise: name, weight: w, reps: r, estimated1rm: e1rm });
      }
    }
  }

  // Check if updating existing workout
  const idx = data.workouts.findIndex(w => w.id === workout.id);
  if (idx >= 0) {
    data.workouts[idx] = workout;
  } else {
    data.workouts.push(workout);
  }

  saveData(data);
  return { workout, newPRs };
}

function deleteWorkout(id) {
  const data = loadData();
  data.workouts = data.workouts.filter(w => w.id !== id);
  // Recalculate all PRs
  data.personalRecords = recalculateAllPRs(data.workouts);
  saveData(data);
}

function recalculateAllPRs(workouts) {
  const prs = {};
  for (const w of workouts) {
    for (const ex of w.exercises) {
      const name = ex.name.trim();
      if (!name) continue;
      for (const set of ex.sets) {
        const weight = parseFloat(set.weight) || 0;
        const reps = parseInt(set.reps) || 0;
        if (weight <= 0 || reps <= 0) continue;
        const e1rm = estimate1RM(weight, reps);
        if (!prs[name] || e1rm > prs[name].estimated1rm) {
          prs[name] = { weight, reps, estimated1rm: e1rm, date: w.date };
        }
      }
    }
  }
  return prs;
}

// --- Personal Records ---

function getAllPRs() {
  return loadData().personalRecords;
}

// --- AI Analyses ---

function saveAIAnalysis(analysis) {
  const data = loadData();
  analysis.id = Date.now().toString(36);
  analysis.createdAt = new Date().toISOString();
  data.aiAnalyses.unshift(analysis); // newest first
  // Keep only last 20
  if (data.aiAnalyses.length > 20) data.aiAnalyses = data.aiAnalyses.slice(0, 20);
  saveData(data);
  return analysis;
}

function getAllAIAnalyses() {
  return loadData().aiAnalyses;
}

// --- Settings ---

function getSettings() {
  return loadData().settings;
}

function saveSettings(settings) {
  const data = loadData();
  data.settings = { ...data.settings, ...settings };
  saveData(data);
}

// --- Stats ---

function getStats() {
  const data = loadData();
  const workouts = data.workouts;
  const total = workouts.length;
  const prCount = Object.keys(data.personalRecords).length;

  // Workouts this week
  const now = new Date();
  const weekStart = new Date(now);
  weekStart.setDate(now.getDate() - now.getDay());
  weekStart.setHours(0, 0, 0, 0);
  const weekWorkouts = workouts.filter(w => new Date(w.date) >= weekStart).length;

  // Streak: consecutive days with a workout
  const streak = calculateStreak(workouts);

  return { total, weekWorkouts, prCount, streak };
}

function calculateStreak(workouts) {
  if (!workouts.length) return 0;
  const dates = [...new Set(workouts.map(w => w.date))].sort().reverse();
  if (!dates.length) return 0;

  const today = new Date().toISOString().split('T')[0];
  const yesterday = new Date(Date.now() - 86400000).toISOString().split('T')[0];

  if (dates[0] !== today && dates[0] !== yesterday) return 0;

  let streak = 1;
  for (let i = 1; i < dates.length; i++) {
    const diff = (new Date(dates[i - 1]) - new Date(dates[i])) / 86400000;
    if (diff === 1) streak++;
    else break;
  }
  return streak;
}

// --- Weight Recommendations ---
/**
 * For each exercise in recent workouts, suggest next weight.
 * Logic: if all sets hit >= target reps with good form, increase weight.
 */
function getWeightRecommendations() {
  const data = loadData();
  const { upperIncrement, lowerIncrement } = data.settings;
  const workouts = data.workouts.sort((a, b) => new Date(b.date) - new Date(a.date));
  const recs = {};
  const exerciseDone = new Set();

  for (const workout of workouts) {
    for (const exercise of workout.exercises) {
      const name = exercise.name.trim();
      if (!name || exerciseDone.has(name)) continue;
      exerciseDone.add(name);

      if (!exercise.sets.length) continue;
      const validSets = exercise.sets.filter(s => parseFloat(s.weight) > 0 && parseInt(s.reps) > 0);
      if (!validSets.length) continue;

      const maxWeight = Math.max(...validSets.map(s => parseFloat(s.weight)));
      const avgReps = validSets.reduce((acc, s) => acc + parseInt(s.reps), 0) / validSets.length;
      const allSetsGood = validSets.every(s => parseInt(s.reps) >= 8);

      const isLeg = /squat|leg|deadlift|curl de pierna|prensa|sentadilla|peso muerto/i.test(name);
      const increment = isLeg ? (lowerIncrement || 5) : (upperIncrement || 2.5);

      if (allSetsGood && avgReps >= 8) {
        recs[name] = { current: maxWeight, recommended: maxWeight + increment, action: 'up' };
      } else {
        recs[name] = { current: maxWeight, recommended: maxWeight, action: 'same' };
      }
    }
    if (Object.keys(recs).length >= 6) break; // Limit to 6 most recent exercises
  }

  return recs;
}

// --- Workout Data for AI ---

function getWorkoutsForWeek(weekOffset = 0) {
  const now = new Date();
  const dayOfWeek = now.getDay();
  const startOfWeek = new Date(now);
  startOfWeek.setDate(now.getDate() - dayOfWeek - weekOffset * 7);
  startOfWeek.setHours(0, 0, 0, 0);
  const endOfWeek = new Date(startOfWeek);
  endOfWeek.setDate(startOfWeek.getDate() + 6);
  endOfWeek.setHours(23, 59, 59, 999);

  return loadData().workouts.filter(w => {
    const d = new Date(w.date);
    return d >= startOfWeek && d <= endOfWeek;
  }).sort((a, b) => new Date(a.date) - new Date(b.date));
}

// --- Helpers ---

/** Epley formula: 1RM ≈ weight * (1 + reps/30) */
function estimate1RM(weight, reps) {
  if (reps === 1) return weight;
  return Math.round(weight * (1 + reps / 30) * 10) / 10;
}

function getExerciseNames() {
  const data = loadData();
  const names = new Set();
  for (const w of data.workouts) {
    for (const ex of w.exercises) {
      if (ex.name.trim()) names.add(ex.name.trim());
    }
  }
  return [...names].sort();
}

function getProgressDataForExercise(exerciseName, metric = 'max_weight') {
  const workouts = getAllWorkouts().reverse(); // oldest first
  const points = [];

  for (const workout of workouts) {
    const exercise = workout.exercises.find(e => e.name.trim() === exerciseName);
    if (!exercise || !exercise.sets.length) continue;

    const validSets = exercise.sets.filter(s => parseFloat(s.weight) > 0 && parseInt(s.reps) > 0);
    if (!validSets.length) continue;

    let value;
    if (metric === 'max_weight') {
      value = Math.max(...validSets.map(s => parseFloat(s.weight)));
    } else if (metric === 'total_volume') {
      value = validSets.reduce((acc, s) => acc + parseFloat(s.weight) * parseInt(s.reps), 0);
    } else if (metric === 'estimated_1rm') {
      value = Math.max(...validSets.map(s => estimate1RM(parseFloat(s.weight), parseInt(s.reps))));
    }

    points.push({ date: workout.date, value: Math.round(value * 10) / 10 });
  }

  return points;
}

function clearAllData() {
  localStorage.removeItem(DB_KEY);
}
