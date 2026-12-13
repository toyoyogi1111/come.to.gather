// Starting data for come.to.gather. Run `node scripts/build-seed.mjs` to regenerate
// migrations/0002_seed.sql. After the first deploy, change everything from the studio.

export const practitioners = [
  {
    pid: 'toyo',
    name: 'toyogi',
    email: 'toyo.yogi.1@gmail.com',
    hosts: 'toyo.cometogather.us',
    timezone: 'America/Detroit',
    settings: {
      notice_hours: 24,      // earliest a client can book, hours from now
      horizon_days: 60,      // how far ahead the calendar opens
      slot_step: 30,         // start times every 30 minutes
      cancel_hours: 24,      // clients can cancel online until this many hours before
      location: 'Kalamazoo, Michigan',
      online_note: 'I\'ll send your video link by email before we meet.',
    },
  },
];

export const services = [
  {
    id: 'svc_unity', pid: 'toyo', slug: 'unity', sort: 1,
    name: 'The Unity Mirror', kicker: 'In-depth reading',
    blurb: 'A full reading of your chart, woven with personalized insight.',
    minutes: 60, buffer_min: 15, price_label: '$111',
    modes: ['Online', 'In person in Kalamazoo'],
    pay_link: 'https://buy.stripe.com/fZu8wO0OueKX0R2cry4wM02',
    forms: ['reading-intake', 'reading-agreement'], people: 1,
  },
  {
    id: 'svc_unity2', pid: 'toyo', slug: 'unity2', sort: 2,
    name: 'The Unity Mirror for Two', kicker: 'For two',
    blurb: 'A Musubi reading for two that shows what you create together, for partners, friends or a mama and her grown child.',
    minutes: 90, buffer_min: 15, price_label: '$222',
    modes: ['Online', 'In person in Kalamazoo'],
    pay_link: 'https://buy.stripe.com/3cI8wOfJobyL7fq8bi4wM06',
    forms: ['reading-intake', 'reading-agreement'], people: 2,
  },
];

// Thursdays 10:00 to 3:00 to start. Change in Studio › Hours.
export const availability = [
  { pid: 'toyo', weekday: 4, start_min: 600, end_min: 900 },
];

const birth = (p = '', who = 'Your') => [
  { k: p + 'birth_date', label: `${who} birth date`, type: 'date', req: true },
  { k: p + 'birth_time', label: `${who} birth time`, type: 'time',
    help: 'From a birth certificate if you have it. The closer the time, the clearer the reading.' },
  { k: p + 'birth_time_unknown', label: 'I don\'t know this birth time', type: 'checkbox' },
  { k: p + 'birth_place', label: `${who} birth city`, type: 'text', req: true,
    help: 'City, state or province, and country' },
];

export const forms = [
  {
    id: 'frm_reading_intake', pid: 'toyo', slug: 'reading-intake', kind: 'intake', active: 1,
    title: 'Before your reading',
    intro: 'A few details so I can prepare your chart before we meet.',
    fields: [
      { k: 'name', label: 'Your name', type: 'text', req: true },
      { k: 'pronouns', label: 'Pronouns', type: 'text' },
      { k: 'email', label: 'Email', type: 'email', req: true },
      { k: 'phone', label: 'Phone', type: 'tel', help: 'For a quick text if we need to reach each other on the day.' },
      ...birth(),
      { k: 'guest_name', label: 'Their name', type: 'text', req: true, for2: true, section: 'The second person' },
      ...birth('guest_', 'Their').map(f => ({ ...f, for2: true })),
      { k: 'calling', label: 'What\'s calling you to this reading?', type: 'textarea', req: true },
      { k: 'focus', label: 'Anything you\'d love us to look at together?', type: 'textarea' },
      { k: 'heard', label: 'How did you find me?', type: 'select',
        opts: ['A friend', 'Instagram', 'Facebook', 'Substack', 'Juicy Leaf', 'Somewhere else'] },
    ],
  },
  {
    id: 'frm_reading_agreement', pid: 'toyo', slug: 'reading-agreement', kind: 'consent', active: 1,
    title: 'Our reading agreement',
    intro: 'Please read this through and sign at the bottom.',
    agreement: [
      '## Our time together',
      'This reading is a space for reflection. I bring your chart, personalized insight from astrology, Human Design and Gene Keys, and my own lived experience. You bring your questions and your own knowing. You are always the one who decides what fits.',
      '## What a reading can hold',
      'Readings are spiritual and reflective. They aren\'t medical, psychological, legal or financial advice, and they don\'t replace care from a licensed professional. If you\'re carrying something heavy, I\'m glad to share people I trust.',
      '## Recording',
      'Online readings can be recorded so you can listen again. A recording is shared only with you. Choose below whether you\'d like yours recorded.',
      '## Your details',
      'Your birth details and everything you share stay private. I use them only to prepare and hold your reading, and I never sell or share them.',
      '## Changing plans',
      'Life happens. If you need to move your reading, please let me know at least 24 hours ahead and we\'ll find a new time.',
    ].join('\n\n'),
    fields: [
      { k: 'recording', label: 'Recording', type: 'radio', req: true,
        opts: ['Yes, please record my online reading', 'Please don\'t record'] },
      { k: 'agree', label: 'I\'ve read this agreement and I agree to it', type: 'checkbox', req: true },
      { k: 'signature', label: 'Sign here', type: 'signature', req: true },
    ],
  },

  // Templates for bodyworkers (Hayley and friends). Inactive for toyo.
  {
    id: 'frm_massage_intake', pid: 'toyo', slug: 'massage-intake', kind: 'intake', active: 0,
    title: 'Massage intake',
    intro: 'This helps me tailor your session and keep you safe on the table.',
    fields: [
      { k: 'name', label: 'Your name', type: 'text', req: true },
      { k: 'email', label: 'Email', type: 'email', req: true },
      { k: 'phone', label: 'Phone', type: 'tel', req: true },
      { k: 'birth_date', label: 'Date of birth', type: 'date', req: true },
      { k: 'emergency', label: 'Emergency contact name and phone', type: 'text', req: true },
      { k: 'reason', label: 'What brings you in today?', type: 'textarea', req: true },
      { k: 'focus_areas', label: 'Areas to focus on', type: 'text' },
      { k: 'avoid_areas', label: 'Areas to avoid', type: 'text' },
      { k: 'pressure', label: 'Pressure you enjoy', type: 'radio', opts: ['Light', 'Medium', 'Firm', 'Deep', 'Not sure yet'] },
      { k: 'conditions', label: 'Do any of these apply right now?', type: 'checks',
        opts: ['High blood pressure', 'Diabetes', 'Pregnancy', 'Recent surgery or injury', 'Blood clots or varicose veins', 'Skin condition', 'Numbness or tingling', 'None of these'] },
      { k: 'conditions_more', label: 'Tell me more about anything you checked', type: 'textarea' },
      { k: 'medications', label: 'Medications, including blood thinners or pain relievers', type: 'textarea' },
      { k: 'allergies', label: 'Allergies or sensitivities to oils, lotions or scents', type: 'textarea' },
      { k: 'under_care', label: 'Are you under a doctor\'s care for anything?', type: 'radio', opts: ['Yes', 'No'] },
    ],
  },
  {
    id: 'frm_massage_consent', pid: 'toyo', slug: 'massage-consent', kind: 'consent', active: 0,
    title: 'Massage consent',
    intro: 'Please read and sign before your first session.',
    agreement: [
      '## Your session',
      'Massage is offered for relaxation and relief of muscular tension. I don\'t diagnose illness or prescribe, and massage doesn\'t replace medical care.',
      '## Your health',
      'I\'ve shared my health history honestly, and I\'ll let my therapist know about any changes before future sessions.',
      '## Your comfort',
      'I can ask to change pressure, skip an area, or stop the session at any time. I\'ll be properly draped throughout.',
      '## Respect',
      'Any sexual comment or conduct ends the session right away, with the full fee due.',
      '## Changing plans',
      'Please give at least 24 hours notice to reschedule.',
    ].join('\n\n'),
    fields: [
      { k: 'agree', label: 'I\'ve read this consent and I agree to it', type: 'checkbox', req: true },
      { k: 'signature', label: 'Sign here', type: 'signature', req: true },
    ],
  },
];
