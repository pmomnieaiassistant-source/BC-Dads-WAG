function fuelCount_(it) {
  if (+it.servings > 0) return +it.servings;
  // Early versions stored coffee quantities in fluid ounces, cans or cups.
  return /^(?:fl\.? ?oz|ounces?|oz|ml|l|g|grams?|lb|pints? of|milliliters?)$/i.test(it.unit) ? 1 : (+it.quantity || 1);
}

function fuelNutrition_(rows) {
  var days = {};
  rows.forEach(function(row) {
    var day = row.local_date;
    var d = days[day] || (days[day] = { cal: 0, protein: 0, carbs: 0, fat: 0, caffeine: 0, coffee: 0,
      drinks: 0, alcohol: 0, late: 0, snacks: 0, condiments: 0, coffeeExtras: 0, alcoholCal: 0, food: 0 });
    var time = row.local_time.split(':');
    var minute = Number(time[0]) * 60 + Number(time[1]);
    if (minute < 60 * FUEL_DAY_START_HOUR) minute += 1440;
    var ate = false;
    d.cal += num_(row.calories, 0);
    fuelItems_(row).forEach(function(it) {
      var cal = +it.calories || 0, extra = Math.min(cal, +it.extras || 0);
      if (it.sugar_g == null) d.sugarPartial = true;
      else d.sugar = round2_((d.sugar || 0) + Number(it.sugar_g));
      if (it.added_sugar_g == null) d.addedSugarPartial = true;
      else d.addedSugar = round2_((d.addedSugar || 0) + Number(it.added_sugar_g));
      d.protein += +it.protein_g || 0;
      d.carbs += +it.carbs_g || 0;
      d.fat += +it.fat_g || 0;
      d.caffeine += +it.caffeine_mg || 0;
      d.alcohol += +it.alcohol_drinks || 0;
      if (it.caffeine_mg > 0) d.lastCaffeine = Math.max(d.lastCaffeine || 0, minute);
      if (it.category === 'coffee') d.coffee += fuelCount_(it);
      if (it.category === 'alcohol' || it.alcohol_drinks > 0) {
        d.drinks += fuelCount_(it);
        d.alcoholCal += cal;
      } else if (it.category === 'coffee') d.coffeeExtras += extra;
      else if (it.category === 'snack' || it.category === 'dessert') d.snacks += cal;
      else d.condiments += extra;
      if (['meal', 'snack', 'dessert'].indexOf(it.category) >= 0) ate = true;
    });
    if (ate) {
      d.food++;
      d.first = d.first == null ? minute : Math.min(d.first, minute);
      d.last = Math.max(d.last || 0, minute);
      if (minute >= 1380) d.late++;
    }
  });
  return days;
}

function fuelDayData_(me, notes, rows, tz) {
  var days = fuelNutrition_(rows);
  function get(day) { return days[day] || (days[day] = {}); }
  Object.keys(notes.weight).forEach(function(day) { get(day).weight = notes.weight[day]; });
  Object.keys(notes.complete).forEach(function(day) { get(day).complete = true; });
  readTable_(TAB.CYCLES).forEach(function(r) {
    if (r.participant_id !== me.pid || r.strain === '') return;
    var date = isoOf_(r.cycle_date, tz);
    if (date) get(date).strain = +r.strain;
  });
  readTable_(TAB.WORKOUTS).forEach(function(w) {
    if (w.participant_id !== me.pid || w.status === 'deleted' || w.source !== 'whoop') return;
    var date = isoOf_(w.workout_date, tz);
    if (!date) return;
    var day = get(date);
    day.minutes = (day.minutes || 0) + Math.round(num_(w.duration_minutes, 0));
    day.activities = (day.activities || []).concat(w.activity);
  });
  fuelHealthRows_(me).forEach(function(row) {
    var month = fuelJson_(row.data, {});
    Object.keys(month).forEach(function(day) {
      Object.assign(get(day), month[day]);
    });
  });
  return days;
}

function fuelMean_(values) {
  return values.length ? Math.round(values.reduce(function(a, b) { return a + b; }, 0) / values.length * 10) / 10 : null;
}

function fuelWeekly_(days, end) {
  var dates = Object.keys(days).filter(function(d) { return d >= addDays_(end, -6) && d <= end; }).sort();
  var food = dates.filter(function(d) { return days[d].cal != null; });
  var complete = food.filter(function(d) { return days[d].complete; });
  if (!food.length && !dates.some(function(d) { return days[d].weight; })) return null;
  function sum(field) { return Math.round(food.reduce(function(n, d) { return n + (days[d][field] || 0); }, 0)); }
  function weights(offset) {
    return fuelMean_(Object.keys(days).filter(function(d) {
      return days[d].weight && d >= addDays_(end, offset - 6) && d <= addDays_(end, offset);
    }).map(function(d) { return days[d].weight; }));
  }
  var weight = weights(0), prior = weights(-7);
  var late = food.filter(function(d) { return days[d].late; });
  var sentences = [];
  var avg = fuelMean_(complete.map(function(d) { return days[d].cal; }));
  if (avg != null) sentences.push('You averaged ' + Math.round(avg) + ' calories across ' + complete.length + (complete.length === 1 ? ' completed day.' : ' completed days.'));
  else if (food.length) sentences.push('You logged ' + sum('cal') + ' calories in total. Mark full days complete to compare daily averages.');
  if (weight != null) {
    var change = prior == null ? '' : weight === prior ? ', the same as last week' :
      ', ' + round2_(Math.abs(weight - prior)) + ' lb ' + (weight > prior ? 'above' : 'below') + ' last week';
    sentences.push('Your average weight was ' + weight + ' lb' + change + '.');
  }
  ['sugar','addedSugar'].forEach(function(field) {
    var known = food.filter(function(d) { return days[d][field] != null && !days[d][field + 'Partial']; });
    if (known.length) sentences.push((field === 'sugar' ? 'Total sugar' : 'Added sugar') + ' averaged ' +
      fuelMean_(known.map(function(d) { return days[d][field]; })) + ' g on ' + known.length +
      (known.length === 1 ? ' day' : ' days') + ' with values for every logged item.');
  });
  if (sum('drinks')) sentences.push('You logged ' + sum('drinks') + ' alcoholic drinks, about ' + sum('alcoholCal') + ' calories.');
  if (late.length) {
    var overlap = late.filter(function(d) { return days[d].alcohol > 0; }).length;
    sentences.push('You ate after 11 pm on ' + late.length + (late.length === 1 ? ' night.' : ' nights.') +
      (overlap ? ' Alcohol was logged on ' + overlap + ' of them.' : ''));
  }
  var next = complete.filter(function(d) { return (days[addDays_(d, 1)] || {}).recovery != null; });
  function recovery(drinking) {
    return next.filter(function(d) { return !!days[d].alcohol === drinking; }).map(function(d) { return days[addDays_(d, 1)].recovery; });
  }
  var yes = recovery(true), no = recovery(false);
  if (yes.length >= 2 && no.length >= 2) sentences.push('Next-morning recovery averaged ' + fuelMean_(yes) + '% after ' +
    yes.length + ' nights with drinks and ' + fuelMean_(no) + '% after ' + no.length + ' without.');
  var sleep = dates.filter(function(d) { return days[d].sleep != null; }).map(function(d) { return days[d].sleep; });
  if (sleep.length) sentences.push('WHOOP recorded an average of ' + round2_(fuelMean_(sleep) / 60) + ' hours of sleep over ' + sleep.length + ' nights.');
  var metric = late.length ? 'snack' : sum('drinks') ? 'alcohol' : 'caffeine';
  return { end: end, start: addDays_(end, -6), logged: food.length, complete: complete.length,
    calories: sum('cal'), average: avg, sentences: sentences, metric: metric };
}

function fuelInsights_(me, tz, rows) {
  var notes = fuelNotes_(me);
  var days = fuelDayData_(me, notes, rows || fuelRows_(me), tz);
  var today = fuelDay_(new Date(), tz);
  var saturday = addDays_(fuelWeekStart_(today), -1);
  var ends = {};
  Object.keys(days).forEach(function(d) {
    if (days[d].cal != null || days[d].weight) ends[addDays_(d, 6 - new Date(d).getUTCDay())] = true;
  });
  // Recompute on read so backdated meals, new measurements and corrections
  // also update past reports, including weeks missed by the hourly trigger.
  var reports = Object.keys(ends).filter(function(end) { return end <= saturday; }).sort().reverse().map(function(end) {
    var fresh = fuelWeekly_(days, end);
    return JSON.stringify(notes.report[end]) === JSON.stringify(fresh) ? notes.report[end] : fresh;
  }).filter(Boolean);
  return { days: days, whoop: fuelWhoopState_(me), reports: reports, current: fuelWeekly_(days, today) };
}

function fuelHourly_() {
  var settings = readSettings_(), tz = settings.timezone || 'America/New_York';
  var now = new Date(), today = fuelDay_(now, tz);
  var sunday = new Date(today).getUTCDay() === 0 && Number(Utilities.formatDate(now, tz, 'HH')) >= 18;
  var started = Date.now();
  readPeople_().forEach(function(me) {
    if (!me.active || !fuelAllowed_(me, settings) || Date.now() - started > 50000) return;
    try {
      var status = fuelWhoopState_(me);
      if (status.enabled) fuelSyncHealth_(me, tz, true);
    } catch (err) { Logger.log('Fuel health sync will retry next hour.'); }
    // One draft per week, only after the member opts in by approving a strategy.
    try {
      var n = fuelNotes_(me), week = fuelWeekStart_(today);
      if (n.coach.master && n.coach.master.approved && n.coach.master.approved.automatic &&
          !n.coach[week] && Date.now() - started < 40000) {
        var props = PropertiesService.getScriptProperties(), marker = 'fuel_week_attempt_' + me.pid;
        if (props.getProperty(marker) !== week) {
          props.setProperty(marker, week);
          fuelCoach_(me, { id: week, op: 'draft', revision: '' }, settings, tz);
        }
      }
    } catch (err) { Logger.log('Weekly draft available on demand.'); }
    if (!sunday) return;
    try {
      var notes = fuelNotes_(me);
      var end = addDays_(today, -1);
      var report = fuelWeekly_(fuelDayData_(me, notes, fuelRows_(me), tz), end);
      if (report && JSON.stringify(report) !== JSON.stringify(notes.report[end])) {
        fuelLocked_(function() { fuelPut_(me, 'report', end, report); });
      }
    } catch (err) { Logger.log('Fuel weekly summary will be refreshed in the app.'); }
  });
}
