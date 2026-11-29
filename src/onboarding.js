const PROFILE_STORAGE_KEY = 'lmq-ar-user-profile-v1';

const STEPS = [
  {
    field: 'gender',
    label: 'Gender',
    question: 'How do you identify?',
    description: 'Choose the option that feels right for you.',
    options: [
      { value: 'Male', illustration: 'male' },
      { value: 'Female', illustration: 'female' }
    ]
  },
  {
    field: 'face_shape',
    label: 'Face Shape',
    question: 'What is your face shape?',
    description: 'Choose the outline that looks closest to your face.',
    options: [
      { value: 'Oval', illustration: 'oval' },
      { value: 'Round', illustration: 'round' },
      { value: 'Square', illustration: 'square' },
      { value: 'Heart', illustration: 'heart' },
      { value: 'Diamond', illustration: 'diamond' },
      { value: 'Oblong / Rectangle', illustration: 'oblong' }
    ]
  },
  {
    field: 'hair_length',
    label: 'Hair Length',
    question: 'How long is your hair?',
    description: 'Pick the length you wear most often.',
    options: [
      { value: 'Short Hair', illustration: 'short' },
      { value: 'Long Hair', illustration: 'long' }
    ]
  },
  {
    field: 'hair_texture',
    label: 'Hair Texture',
    question: 'What is your natural hair texture?',
    description: 'Choose the texture closest to your natural hair.',
    options: [
      { value: 'Straight', illustration: 'straight' },
      { value: 'Wavy', illustration: 'wavy' },
      { value: 'Curly', illustration: 'curly' }
    ]
  }
];

const FACE_SHAPES = {
  oval: 'M50 10 C68 10 78 27 76 49 C74 72 62 88 50 91 C38 88 26 72 24 49 C22 27 32 10 50 10Z',
  round: 'M50 12 C70 12 80 27 79 48 C78 69 66 84 50 87 C34 84 22 69 21 48 C20 27 30 12 50 12Z',
  square: 'M31 14 Q50 9 69 14 L76 32 L74 63 Q67 81 50 87 Q33 81 26 63 L24 32Z',
  heart: 'M50 88 Q34 77 26 57 Q18 36 28 19 Q37 8 50 22 Q63 8 72 19 Q82 36 74 57 Q66 77 50 88Z',
  diamond: 'M50 9 Q61 14 70 27 Q79 40 73 54 Q66 73 50 89 Q34 73 27 54 Q21 40 30 27 Q39 14 50 9Z',
  oblong: 'M50 8 C68 8 75 26 74 50 C73 75 62 91 50 94 C38 91 27 75 26 50 C25 26 32 8 50 8Z'
};

function svgFrame(contents, extraClass = '') {
  return `<svg class="profile-illustration ${extraClass}" viewBox="0 0 100 100" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">${contents}</svg>`;
}

function faceDetails(path, options = {}) {
  const { hair = false, long = false } = options;
  const hairPath = hair
    ? (long
      ? '<path class="illustration-hair" d="M25 45 Q19 17 49 14 Q80 14 75 45 L73 79 Q68 71 66 48 Q60 37 50 36 Q37 36 33 48 L31 80 Q25 71 25 45Z"/>'
      : '<path class="illustration-hair" d="M25 44 Q21 17 49 14 Q78 13 75 43 L66 35 Q52 29 37 36 L29 44Z"/>')
    : '';
  return `${hairPath}<path class="illustration-face" d="${path}"/><path class="illustration-detail" d="M39 47h3m17 0h3M50 49l-2 13h4m-9 8q7 5 14 0"/>`;
}

function illustrationFor(field, illustration) {
  if (field === 'gender') {
    const path = 'M50 24 C62 24 68 34 67 47 C66 59 59 66 50 68 C41 66 34 59 33 47 C32 34 38 24 50 24Z';
    const shoulders = '<path class="illustration-outline" d="M24 90 Q27 73 40 69 L50 78 L60 69 Q73 73 76 90Z"/>';
    const hair = illustration === 'female'
      ? '<path class="illustration-hair" d="M31 48 Q26 20 50 17 Q75 18 69 50 L68 73 Q63 68 63 49 Q59 39 50 39 Q40 39 37 49 L36 73 Q31 68 31 48Z"/>'
      : '<path class="illustration-hair" d="M32 44 Q32 20 50 18 Q68 20 68 44 L61 38 Q50 33 39 39Z"/>';
    return svgFrame(`${shoulders}${hair}<path class="illustration-face" d="${path}"/><path class="illustration-detail" d="M42 48h3m8 0h3M50 50l-2 9h4m-8 5q6 4 12 0"/>`);
  }

  if (field === 'face_shape') {
    return svgFrame(faceDetails(FACE_SHAPES[illustration] || FACE_SHAPES.oval, { hair: true }));
  }

  if (field === 'hair_length') {
    const baseFace = 'M50 24 C63 24 69 35 67 49 C66 62 59 69 50 71 C41 69 34 62 33 49 C31 35 37 24 50 24Z';
    const hair = illustration === 'long'
      ? '<path class="illustration-hair" d="M31 49 Q25 19 50 17 Q76 18 69 49 L68 92 Q62 86 62 51 Q58 40 50 39 Q40 39 37 51 L36 92 Q31 85 31 49Z"/>'
      : '<path class="illustration-hair" d="M31 49 Q28 19 50 17 Q73 19 69 49 L63 40 Q50 34 38 41Z"/>';
    return svgFrame(`${hair}<path class="illustration-face" d="${baseFace}"/><path class="illustration-detail" d="M42 49h3m8 0h3M50 51l-2 9h4m-8 4q6 4 12 0"/>`);
  }

  const strandMap = {
    straight: '<path class="illustration-hairline" d="M31 23v56M42 18v65M53 18v65M64 22v57M73 30v46"/>',
    wavy: '<path class="illustration-hairline" d="M31 22q-8 9 0 18t0 18t0 18M42 17q-9 10 0 20t0 20t0 20M53 17q-9 10 0 20t0 20t0 20M64 21q-9 10 0 20t0 20t0 18M73 30q-8 8 0 16t0 16"/>',
    curly: '<path class="illustration-hairline" d="M34 24c-8-6-13 5-6 10c-8 5-3 16 5 12c-9 9 0 17 7 11c-5 11 6 16 12 8c4 10 15 7 15-2c9 4 15-6 9-12c9-7 3-17-6-13c4-9-5-16-12-10c-5-9-16-7-17 1"/>'
  };
  return svgFrame(`${strandMap[illustration] || strandMap.straight}<path class="illustration-outline" d="M24 20 Q50 9 76 20 L72 83 Q50 91 28 83Z"/>`, `texture-${illustration}`);
}

function createOptionCard(step, option, selectedValue) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'onboarding-option';
  button.dataset.profileChoice = '';
  button.dataset.profileField = step.field;
  button.dataset.profileValue = option.value;
  button.setAttribute('aria-pressed', String(selectedValue === option.value));
  button.classList.toggle('is-selected', selectedValue === option.value);

  const illustration = document.createElement('span');
  illustration.className = 'onboarding-illustration';
  illustration.innerHTML = illustrationFor(step.field, option.illustration);

  const label = document.createElement('span');
  label.className = 'onboarding-option-label';
  label.textContent = option.value;

  button.append(illustration, label);
  return button;
}

function isValidProfile(candidate) {
  if (!candidate || typeof candidate !== 'object') return false;
  return STEPS.every((step) => step.options.some((option) => option.value === candidate[step.field]));
}

function copyProfile(candidate) {
  if (!isValidProfile(candidate)) return null;
  return Object.fromEntries(STEPS.map((step) => [step.field, candidate[step.field]]));
}

function readStoredProfile() {
  try {
    return copyProfile(JSON.parse(window.localStorage.getItem(PROFILE_STORAGE_KEY) || 'null'));
  } catch {
    return null;
  }
}

export let userProfile = readStoredProfile();

function exposeProfile(profile) {
  userProfile = profile ? Object.freeze({ ...profile }) : null;
  window.leMaquillageUserProfile = userProfile ? { ...userProfile } : null;
  window.userProfile = window.leMaquillageUserProfile;
  return userProfile;
}

exposeProfile(userProfile);

export function getUserProfile() {
  return userProfile ? { ...userProfile } : null;
}

export function saveUserProfile(candidate) {
  const profile = copyProfile(candidate);
  if (!profile) {
    throw new Error('Complete all four profile selections before continuing.');
  }

  exposeProfile(profile);
  try {
    window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
    window.leMaquillageProfileStored = true;
  } catch {
    window.leMaquillageProfileStored = false;
  }
  return getUserProfile();
}

export function setupOnboarding({ root, onStartTracking }) {
  if (!root) throw new Error('The onboarding root element was not found.');

  const app = root.closest('.app');
  const title = root.querySelector('#onboarding-title');
  const lead = root.querySelector('.onboarding-heading > p:last-child');
  const progress = root.querySelector('#onboarding-progress');
  const panel = root.querySelector('#onboarding-step');
  const answers = { ...(userProfile || {}) };
  let currentStep = 0;

  function renderProgress() {
    progress.replaceChildren();
    STEPS.forEach((step, index) => {
      const item = document.createElement('li');
      item.className = 'onboarding-progress-item';
      item.classList.toggle('is-current', currentStep === index);
      item.classList.toggle('is-complete', Boolean(answers[step.field]) || currentStep > index);
      if (currentStep === index) item.setAttribute('aria-current', 'step');

      const number = document.createElement('span');
      number.className = 'onboarding-progress-number';
      number.textContent = String(index + 1).padStart(2, '0');
      const label = document.createElement('span');
      label.className = 'onboarding-progress-label';
      label.textContent = step.label;
      item.append(number, label);
      progress.append(item);
    });
  }

  function setHeading(isConfirmation) {
    if (isConfirmation) {
      title.textContent = 'Your Profile Is Ready!';
      lead.textContent = 'Review your selections before entering the live hairstyle studio.';
    } else {
      title.textContent = 'Let’s find your look';
      lead.textContent = 'Answer a few quick questions to personalize your virtual hairstyle session.';
    }
  }

  function renderStep({ focus = false } = {}) {
    const step = STEPS[currentStep];
    setHeading(false);
    renderProgress();
    panel.classList.remove('is-confirmation');
    panel.innerHTML = `
      <div class="onboarding-step onboarding-enter">
        <div class="onboarding-step-heading">
          <p class="onboarding-step-count">STEP ${String(currentStep + 1).padStart(2, '0')} <span>/ 04</span></p>
          <h3 id="onboarding-question" tabindex="-1">${step.question}</h3>
          <p>${step.description}</p>
        </div>
        <div class="onboarding-options" data-option-count="${step.options.length}" role="group" aria-label="${step.question}"></div>
        <div class="onboarding-actions">
          <button class="btn btn-outline" type="button" data-onboarding-action="back" ${currentStep === 0 ? 'disabled' : ''}>Back</button>
          <button class="btn btn-primary" type="button" data-onboarding-action="continue" ${answers[step.field] ? '' : 'disabled'}>Continue</button>
        </div>
      </div>`;

    const optionsContainer = panel.querySelector('.onboarding-options');
    step.options.forEach((option) => {
      optionsContainer.append(createOptionCard(step, option, answers[step.field]));
    });
    if (focus) panel.querySelector('#onboarding-question').focus({ preventScroll: true });
  }

  function renderConfirmation({ focus = false } = {}) {
    setHeading(true);
    renderProgress();
    panel.classList.add('is-confirmation');
    panel.innerHTML = `
      <div class="onboarding-confirmation onboarding-enter">
        <div class="onboarding-step-heading">
          <p class="onboarding-step-count">PROFILE SUMMARY</p>
          <h3 id="profile-summary-heading" tabindex="-1">A little more you.</h3>
          <p>These details stay on this device and help personalize your session.</p>
        </div>
        <div class="onboarding-summary" aria-label="Your profile selections"></div>
        <p class="onboarding-storage-note" role="status" hidden></p>
        <div class="onboarding-actions onboarding-confirm-actions">
          <button class="btn btn-outline" type="button" data-onboarding-action="back">Back</button>
          <button class="btn btn-primary" type="button" data-onboarding-action="start">Start Face Tracking</button>
        </div>
      </div>`;

    const summary = panel.querySelector('.onboarding-summary');
    STEPS.forEach((step, index) => {
      const row = document.createElement('div');
      row.className = 'onboarding-summary-row';
      const details = document.createElement('div');
      const label = document.createElement('span');
      label.className = 'onboarding-summary-label';
      label.textContent = step.label;
      const value = document.createElement('strong');
      value.textContent = answers[step.field];
      details.append(label, value);

      const edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'btn btn-outline onboarding-edit-button';
      edit.dataset.onboardingAction = 'edit';
      edit.dataset.stepIndex = String(index);
      edit.setAttribute('aria-label', `Edit ${step.label}`);
      edit.textContent = 'Edit';
      row.append(details, edit);
      summary.append(row);
    });

    if (focus) panel.querySelector('#profile-summary-heading').focus({ preventScroll: true });
  }

  function render({ focus = false } = {}) {
    if (currentStep >= STEPS.length) renderConfirmation({ focus });
    else renderStep({ focus });
  }

  root.addEventListener('click', async (event) => {
    const choice = event.target.closest('[data-profile-choice]');
    if (choice && root.contains(choice)) {
      const field = choice.dataset.profileField;
      answers[field] = choice.dataset.profileValue;
      panel.querySelectorAll('[data-profile-choice]').forEach((option) => {
        const selected = option === choice;
        option.classList.toggle('is-selected', selected);
        option.setAttribute('aria-pressed', String(selected));
      });
      const continueButton = panel.querySelector('[data-onboarding-action="continue"]');
      if (continueButton) continueButton.disabled = false;
      return;
    }

    const actionButton = event.target.closest('[data-onboarding-action]');
    if (!actionButton || !root.contains(actionButton) || actionButton.disabled) return;
    const action = actionButton.dataset.onboardingAction;

    if (action === 'back') {
      currentStep = Math.max(0, currentStep - 1);
      render({ focus: true });
    } else if (action === 'continue') {
      if (!answers[STEPS[currentStep].field]) return;
      currentStep += 1;
      render({ focus: true });
    } else if (action === 'edit') {
      currentStep = Number(actionButton.dataset.stepIndex);
      render({ focus: true });
    } else if (action === 'start') {
      const storageNote = panel.querySelector('.onboarding-storage-note');
      try {
        const profile = saveUserProfile(answers);
        if (window.leMaquillageProfileStored === false) {
          storageNote.hidden = false;
          storageNote.textContent = 'Browser storage is unavailable. Your profile is available for this session only.';
        }
        actionButton.disabled = true;
        actionButton.textContent = 'Starting camera…';
        if (onStartTracking) await onStartTracking(profile);
      } catch (error) {
        actionButton.disabled = false;
        actionButton.textContent = 'Start Face Tracking';
        storageNote.hidden = false;
        storageNote.textContent = error.message || 'Your profile could not be saved. Please try again.';
      }
    }
  });

  render();
  return {
    getAnswers: () => ({ ...answers }),
    showConfirmation: () => {
      currentStep = STEPS.length;
      render({ focus: true });
    }
  };
}
