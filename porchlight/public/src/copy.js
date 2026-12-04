// Every word the player reads lives here. Components do not hard-code sentences.
// House rules: say the fact, name the action on the button, no label-colon-value,
// no "A · B", no exclamation marks, no promises the game cannot keep.
// One name per thing: nest (the closed box), bowl, hopper, serving, meowdex,
// nest light, bowl light, camera roll.

export const foods = {
  kibble: { name: 'Kibble', lower: 'kibble' },
  freeze: { name: 'Freeze-dried', lower: 'freeze-dried' },
  treats: { name: 'Treats', lower: 'treats' }
};

export const cats = {
  miso: {
    name: 'Miso',
    notes: [
      'Ginger, loud, first to the bowl.',
      'Eats fast and watches the door the whole time.',
      'Has started sitting down to eat instead of crouching.',
      'Headbutts the bowl when it is empty, then looks at you.',
      'Waits on the step before you have poured anything.'
    ]
  },
  pepper: {
    name: 'Pepper',
    notes: [
      'Grey tabby with a notch in the left ear. Keeps to the dark end of the porch.',
      'Takes one piece, carries it off, comes back for the next.',
      'Eats at the bowl now, as long as nothing changes.',
      'Flinches at the bowl light less than before.',
      'Slow-blinks at you between bites.'
    ]
  },
  tofu: {
    name: 'Tofu',
    notes: [
      'White, round, only out in daylight.',
      'Sniffs everything twice before eating any of it.',
      'Leaves exactly three pieces behind, every time.',
      'Rolls over on the warm boards after a meal.',
      'Naps with one paw hanging out of the door.'
    ]
  },
  inky: {
    name: 'Inky',
    notes: [
      'Black with a white bib. Comes after dark.',
      'You mostly see the eyes first.',
      'Sits under the bowl light when it is on.',
      'Chirps once on arriving. That is the whole greeting.',
      'Stays until the bowl light goes off.'
    ]
  },
  clem: {
    name: 'Clementine',
    notes: [
      'Calico. Arrived as if the porch had always been hers.',
      'Picks through a mixed bowl one kind at a time.',
      'Checks every hopper window before settling on one.',
      'Brings a leaf sometimes and leaves it by the bowl.',
      'Sleeps here most afternoons now.'
    ]
  }
};

// What brings each cat the first time. Shown once the cat is around but not yet met.
export const meet = {
  miso: 'Pour some kibble. A ginger cat has been hanging around.',
  pepper: 'A grey cat watches from the fence after 5 in the evening. It eats freeze-dried and keeps away from a lit bowl.',
  tofu: 'A white cat is about in daylight. It comes for treats.',
  inky: 'A black cat comes after 7 at night, to a bowl with the light on. It eats freeze-dried.',
  clem: 'A calico is waiting for a bowl with two kinds of food in it.'
};

export const bonds = ['Stranger', 'Curious', 'Regular', 'Friend', 'Family'];

// One meowdex slot each. title: under the photo. clue: what the photo has to show.
export const shots = {
  first: { title: 'At the bowl', clue: name => `Any clear photo of ${name} at the bowl.` },
  fav: { title: 'Favourite food', clue: (name, food) => `${name} with a mouthful of ${food}.` },
  look: { title: 'Looking up', clue: name => `${name} looks at the camera between bites. It lasts about 2 seconds.` },
  lick: { title: 'Licking', clue: name => `${name} with the tongue out, between bites or after the last one.` },
  yawn: { title: 'Yawn', clue: name => `${name} sometimes yawns after finishing a serving.` },
  sleep: { title: 'Asleep inside', clue: name => `${name} napping in the nest with the nest light on.` },
  peek: { title: 'One eye open', clue: name => `${name} opens an eye now and then during a nap.` },
  eyes: { title: 'Eyes in the dark', clue: name => `${name} at the bowl at night with the bowl light off.` },
  nightlit: { title: 'Night visit', clue: name => `${name} at the bowl at night with the bowl light on.` },
  dusk: { title: 'Dusk', clue: name => `${name} at the bowl between 5 and 7 in the evening.` },
  mixed: { title: 'Mixed bowl', clue: name => `${name} eating from a bowl that holds two kinds of food.` }
};
// The page for the cat that really eats here. A camera cannot tell what the cat is doing,
// so these slots are about when the photo was taken and what was in the bowl.
export const real = {
  fallback: 'Your cat',
  note: 'The cat that eats here, as the bowl camera saw it.',
  shots: {
    day: { title: 'By day', clue: 'At the bowl before 5 in the evening.' },
    dusk: { title: 'At dusk', clue: 'At the bowl between 5 and 7 in the evening.' },
    night: { title: 'At night', clue: 'At the bowl after 7 at night, with the bowl light on.' },
    kibble: { title: 'With kibble', clue: 'After a recorded serving of kibble.' },
    freeze: { title: 'With freeze-dried', clue: 'After a recorded serving of freeze-dried.' },
    treats: { title: 'With treats', clue: 'After a recorded serving of treats, if it is in your care plan.' }
  }
};
export const needsBlanket = 'Cats nap in the nest once it has a blanket. Porch sells one.';

export const careUI = {
  title: 'Today', plan: 'Care plan', loading: 'Connecting to the care record…', offline: 'Care record unavailable. Try again.',
  setup: 'Set your cat’s plan', example: 'Example plan for the simulator. Set the amounts and foods to match your cat’s existing routine.',
  realSetup: 'Choose the schedule, food roles and serving size before the first feed.',
  edit: 'Edit care plan', save: 'Save plan', saved: 'Care plan saved.', tomorrow: 'Your changes start tomorrow. Today’s records stay as they are.',
  configured: 'Amounts follow your plan; they are estimated servings, not measured intake.',
  meal: time => `${time} meal`, water: 'Check the water bowl', waterNote: 'Check or refresh the water, then record it here.',
  waterButton: 'Water checked', manualNote: 'Recorded by you', done: 'Done', due: 'Due now', later: 'Later',
  progress: (n, total) => `${n} / ${total} servings recorded`, main: (n, goal) => `${n} / ${goal} main-food target`,
  extra: n => `${n} extra-food allowance left`, remaining: n => `${n} servings left today`,
  balance: 'Food plan', mainRole: 'Main food', extraRole: 'Extra food', offRole: 'Not in use',
  completed: 'Care complete. Time to enjoy the porch.', next: time => `Next meal at ${time}`,
  waterDue: 'Water check is ready', reward: n => `Today’s care +${n} hearts`, estimate: n => `Care progress ${n}/100`,
  earnings: (n, bonus) => `${n} care hearts${bonus ? ` + ${bonus} rhythm bonus` : ''}`,
  rhythm: n => `${n % 3} / 3 days toward +5 hearts`, rewardHint: 'Care earns up to 20 hearts a day. New discoveries earn 5 each, twice a day.',
  photoBudget: n => `${n} / 2 rewarded discoveries today`, earnToast: n => `Care settled. +${n} hearts for your porch.`,
  choose: 'Choose this serving', preview: (amount, food, left) => `${amount} serving of ${food}. ${left} left today after this.`,
  serve: n => `Serve ${n} portion${n === 1 ? '' : 's'}`, manual: 'Already served by hand', pouring: 'Waiting for the feeder’s result…', updating: 'Updating care record…', stop: 'Stop feeder',
  pending: 'One serving is still being checked. No new serving yet.', uncertain: 'The feeder did not confirm its result. Check the bowl, then record the amount provided.',
  confirm: 'Confirm amount provided', noExtra: 'The extra-food allowance is used. Choose a planned main food.',
  blocks: { setup: 'Set your care plan first.', pending: 'Check the pending serving in Today.', food_off: 'This hopper is not in the plan.', daily_limit: 'Daily allowance reached. Enjoy the Meowdex and porch.', not_due: 'The next meal is later. No serving is due yet.', extra_limit: 'Extra-food allowance used. Choose main food.', portion_limit: 'The serving exceeds this meal’s remaining amount.', small: 'This remainder is too small for the motor. Provide it by hand and record it.' },
  planHint: 'Choose your existing feeding routine. Main food can use any hopper; extras are optional.',
  roleHint: 'Food role follows what is actually in each hopper. Rotation is not a nutrition goal.',
  extraLabel: 'Maximum extra-food servings per day', portionLabel: 'Motor seconds per serving',
  mealTime: 'Meal time', mealSize: 'Servings', addMeal: 'Add meal', remove: 'Remove',
  invalidPlan: 'Use unique meal times, ¼–6 servings per meal, at most 12 per day, and an extra allowance below the daily total. At least one hopper must hold main food.',
  history: 'Today’s record', emptyHistory: 'No servings recorded yet.', deviceSource: 'Feeder confirmed',
  home: 'Care and discoveries build this virtual home. Upgrades never change real feeding limits.',
  growth: (earned, next) => `${earned} lifetime hearts${next ? `. Next visitor at ${next}.` : '. All visitors unlocked.'}`,
  reset: 'Restart the game? Real care records stay.', resetYes: 'Restart game',
  minuteNote: 'A meal stays due until recorded. The first hour earns full routine points.',
  notify: title => `${title} is ready. Open Today to check the record.`,
  virtual: 'Virtual porch', watch: 'Camera', realView: 'Real camera', gameView: 'Virtual view',
  virtualBowl: 'Choose food for the game cats. This only fills the virtual bowl; it never runs the feeder.'
};

export const upgrades = {
  blanket: {
    name: 'Soft blanket',
    does: level => (level ? 'Naps last half as long again.' : 'Cats may nap in the nest after eating. That opens the nest photos.'),
    done: 'As soft as it gets.', bought: 'The blanket is in the nest.'
  },
  bowl: {
    name: 'Deeper bowl',
    does: level => `Holds ${3 + level} virtual servings. Real feeding limits stay the same.`,
    done: 'Holds 4 virtual servings.', bought: 'The virtual porch has a deeper bowl.'
  },
  catnip: {
    name: 'Catnip pot',
    does: level => (level ? 'Cats take half as long again over a serving.' : 'Cats take a quarter longer over a serving, which leaves more time for photos.'),
    done: 'The pot is full.', bought: 'Catnip is by the fence.'
  }
};

const list = names => (names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' and ' + names.at(-1));
const awhile = ms => {
  const minutes = Math.round(ms / 60000);
  if (minutes < 60) return `${Math.max(1, minutes)} min`;
  const hours = Math.round(minutes / 60);
  return hours === 1 ? 'an hour' : `${hours} hours`;
};
const lower = text => text[0].toLowerCase() + text.slice(1);
const amount = count => String(Math.round(count * 10) / 10);

export const line = {
  arrive: name => `${name} is here.`,
  arriveFirst: name => `Someone new at the bowl. This is ${name}.`,
  ate: name => `${name} finished the virtual meal.`,
  ateLiked: (name, food) => `${name} enjoyed the virtual ${food}.`,
  left: name => `${name} left.`,
  nap: name => `${name} went into the nest for a nap.`,
  woke: name => `${name} woke up and left.`,
  bond: (name, level) => [`${name} is getting curious.`, `${name} is a regular now.`, `${name} is a friend now.`, `${name} is family now.`][level - 1],
  newcat: 'Someone new is watching from the fence.',
  empty: 'The virtual bowl is empty. Your care plan keeps track of real servings.',
  petEnough: name => `${name} has had enough petting.`,
  pouring: food => `Pouring ${food}.`,
  served: food => `One serving of ${food} in the bowl.`,
  servedPart: food => `Stopped early. Part of a serving of ${food} is in the bowl.`,
  bowlFull: 'No room in the bowl for another serving.',
  noRations: 'No servings left today. They come back at midnight.',
  day: count => `A new day. ${count} servings to give.`,
  hopperEmpty: food => `The ${food} hopper should be empty by now. Top it up, then tap Refilled.`,
  refilled: food => `${food} hopper counted as full.`,
  busy: 'Still pouring. One hopper at a time.',
  unanswered: 'The cat house did not answer. Check Today for the serving status.',
  fault: 'The feeder motor reported a fault. Check the bowl and Today before another serving.',
  lightFailed: 'The light did not switch.',
  light: { bowl: { on: 'Bowl light on.', off: 'Bowl light off.' }, nest: { on: 'Nest light on.', off: 'Nest light off.' } },
  startled: (name, place) => (place === 'nest' ? `The light woke ${name}, who left.` : `The light came on and ${name} bolted.`),
  shotNew: (name, title, hearts) => `${name}, ${lower(title)}. New in the Meowdex, ${hearts} hearts.`,
  shotAgain: (name, title) => `${name}, ${lower(title)}. Already in the Meowdex.`,
  shotDark: name => `Too dark. ${name} does not show in the photo.`,
  shotEnough: name => `${name} has had enough of the camera this visit.`,
  shotRoll: 'Kept in the camera roll.',
  shotReal: hearts => (hearts ? `Kept in the camera roll, ${hearts} hearts.` : 'Kept in the camera roll.'),
  shotNoPicture: 'No picture from the camera yet.',
  sighting: name => `${name} is at the bowl.`,
  realNow: name => `${name} is at the bowl. A photo now goes in the Meowdex.`,
  walkInSent: 'A stand-in cat is walking up to the bowl camera.',
  hintFull: 'The Meowdex is full.',
  hintNothing: 'Nothing new to photograph at this hour. Other cats keep other hours.',
  away: summary => {
    const names = summary.eaters.map(id => cats[id].name);
    if (!summary.meals) return summary.bowlEmpty ? `You were away ${awhile(summary.awayMs)}. The bowl was empty, so nobody came.` : `You were away ${awhile(summary.awayMs)}. Nobody came by.`;
    return `${list(names)} visited the virtual porch while you were away.`;
  }
};

export const recordingUI = {
  title: 'Camera recordings',
  open: 'Videos',
  hint: 'Save each connected camera as a separate MP4, ready to edit.',
  details: 'Camera picture only, without game overlays or sound. Keep the app open; leaving it saves and ends the take.',
  start: 'Record cameras', stop: 'Stop & save', saving: 'Saving videos…', share: 'Export video',
  empty: 'Your saved takes will appear here.',
  files: 'Also available in Files → On My iPhone → Pawport → Recordings.',
  connect: 'Connect the cat house to record its cameras.',
  connection: 'Stop and save the recording before changing the cat house.',
  failed: 'Could not record. Check the camera connection and free storage.',
  frames: n => `${n} frames received`,
  camera: n => n === 1 ? 'Bowl' : 'Inside',
  recording: time => `Recording (${time})`,
  waiting: 'Waiting for camera frames…'
};

export const filmingUI = {
  title: 'Filming test',
  hint: 'Repeat real feeder shots without meal times or daily limits.',
  notice: 'Real food comes out. Collect it in a separate container. Tests do not change care records or earn hearts.',
  seconds: 'Seconds per take',
  hopper: channel => `Run hopper ${channel}`,
  running: (channel, percent) => `Hopper ${channel} at ${percent}%`,
  done: 'Take complete. Ready to go again.',
  stopped: 'Stopped. Ready for another take.',
  ready: 'Choose a hopper to start a take.',
  stop: 'Stop feeder',
  stopping: 'Stopping…',
  finishFirst: 'Stop or finish this take before changing the connection.',
  connect: 'Connect a cat house to run a real test.',
  invalidSeconds: 'Choose a duration from 1 to 30 seconds.'
};

export const socialUI = {
  title: 'Neighbors',
  word: n => `${n} friends`,
  sharedTitle: 'Shared home',
  sharedCount: '2 caregivers synced',
  sharedHint: 'Everyone at home shares one care ledger and Mia’s Meowdex, so nobody feeds twice.',
  recordedBy: who => `Recorded by ${who}`,
  sharedAlbum: (cat, n, total) => `${cat}’s Meowdex synced with Mom (${n} of ${total} photos)`,
  friendsTitle: 'Friends’ porches',
  friendsHint: 'Share a Meowdex postcard or visit a friend’s porch. Real feeding stays at home.',
  shareBtn: cat => `Share ${cat}’s photo`,
  sharedBtn: 'Postcard sent',
  visitBtn: 'Visit porch',
  visitingBtn: 'Here now',
  sentToast: porch => `Postcard sent to ${porch}.`,
  postcardMeta: (cat, title) => `${cat}, ${title}. Shared just now.`,
  visitTitle: porch => `Visiting ${porch}`,
  visitNote: 'Real feeding limits stay on your own cat house.',
  visitBack: 'Return home',
  visitToast: (porch, cat) => `Visiting ${porch}. ${cat} is out by the bowl.`
};

export const ui = {
  title: 'Pawport',
  titleEmpty: 'Bowl is empty',
  nav: { meowdex: 'Meowdex', porch: 'Porch', social: 'Neighbors', link: 'Cat house' },
  close: 'Close',
  air: (temperature, humidity) => `${temperature.toFixed(1)}°C, ${Math.round(humidity)}% humidity`,
  airCold: (temperature, humidity) => `${temperature.toFixed(1)}°C, ${Math.round(humidity)}% humidity. Cold enough that cats want the nest.`,
  airNone: 'No reading from the sensor',
  left: count => (count >= 0.999 ? `${Math.floor(count + 0.001)} left` : 'Empty'),
  servings: (count, daily) => (count < 0.001 ? 'No servings left today' : `${amount(count)} of ${daily} left today`),
  of: (count, total) => `${count} of ${total}`,
  buy: 'Buy',
  porchFrom: cost => `From ${cost} hearts`,
  porchDone: 'All bought',
  refilled: 'Refilled',
  stop: 'Stop',
  done: 'Done',
  unmet: 'Not met yet',
  locked: hearts => `Visits after ${hearts} total hearts from care and discoveries.`,
  sits: clicks => `Sits through ${clicks} photos a visit.`,
  roll: 'Camera roll',
  rollEmpty: 'Tap the shutter when no game cat is in view to keep what the camera sees.',
  addToMeowdex: 'Add to Meowdex',
  finder: {
    bowl: 'Bowl', nest: 'Inside', light: 'Light', isNew: 'New',
    nobodyBowl: 'Nobody at the bowl', nobodyNest: 'Nobody inside',
    coming: 'Someone is coming',
    dark: 'Too dark to see', darkEyes: 'Two eyes in the dark',
    pose: { eat: 'Eating', look: 'Looking at you', lick: 'Licking', yawn: 'Yawning', sleep: 'Asleep', peek: 'One eye open' },
    enough: 'Done with the camera'
  },
  camStale: 'Picture not updating',
  camOff: 'No picture',
  camTwoOff: 'The second camera is offline.',
  rotate: 'Turn your phone sideways.',
  link: {
    simulated: 'Simulated',
    connected: 'Connected',
    lost: 'Not answering',
    simulatorState: 'No cat house found on this network, so the game is running a simulated one. Motors, lights and cameras are pretend.',
    deviceState: (address, ssid) => `Connected to the cat house at ${address}${ssid ? ` on ${ssid}` : ''}. Serving runs the real motors.`,
    lostState: address => `The cat house at ${address} is not answering. Check that it has power and that this device is on the same Wi-Fi. Nothing will be served until it answers.`,
    addressLabel: 'Cat house address',
    addressHint: 'For example 192.168.0.3 or cat-home.local',
    connect: 'Connect',
    search: 'Look for it again',
    useSimulator: 'Use the simulator',
    notLocal: 'That is not an address on your home network.',
    nameLabel: 'Your cat\'s name',
    nameHint: 'Shown on its page in the Meowdex.',
    dailyLabel: 'Servings a day',
    dailyHint: 'Set this to what your cat should eat. The count starts again at midnight.',
    portionLabel: 'Seconds per serving',
    portionHint: 'How long a hopper motor runs each time you serve.',
    soundLabel: 'Sound',
    nudgeLabel: 'Care reminders while this page is open',
    nudgeDenied: 'Notifications are blocked for this page in the browser.',
    timeLabel: 'Time of day',
    timeHint: 'Simulator only. With a real cat house the game follows the clock.',
    times: { clock: 'Clock', day: 'Day', dusk: 'Dusk', night: 'Night' },
    skipDay: 'Skip to tomorrow',
    walkIn: 'Walk a stand-in cat past the bowl camera',
    walkInHint: 'The simulator puts a cat in the picture for 20 seconds, the way a real one would turn up.',
    refillAll: 'Mark all three hoppers full',
    refilledAll: 'All three hoppers counted as full.',
    reset: 'Start over',
    resetConfirm: 'Tap again to erase the Meowdex and hearts'
  },
  nudgeTitle: 'The bowl is empty',
  nudgeBody: 'Nobody will come by until you pour something.',
  nudgeArrive: name => `${name} is at the bowl`,
  nudgeArriveBody: 'Open the game to take a photo.',
  aria: {
    bowlLight: 'Bowl light', nestLight: 'Nest light', bowlView: 'Look at the bowl', nestView: 'Look inside the nest',
    pet: name => `Pet ${name}`, buy: (name, cost) => `Buy ${name} for ${cost} hearts`, hearts: 'Hearts', shutter: 'Take a photo', servings: 'Servings left today'
  }
};
