import { frontendQuestions } from './frontendQuestions.js';
import { backendQuestions } from './backendQuestions.js';
import { fullstackQuestions } from './fullstackQuestions.js';
import { devopsQuestions } from './devopsQuestions.js';
import { datascienceQuestions } from './datascienceQuestions.js';
import { behavioralAndHrQuestions } from './behavioralAndHrQuestions.js';
import { codingQuestions } from './codingQuestions.js';
import { expandedFrontendQuestions } from './expandedFrontendQuestions.js';
import { expandedBackendQuestions } from './expandedBackendQuestions.js';
import { expandedFullstackQuestions } from './expandedFullstackQuestions.js';
import { expandedDevopsQuestions } from './expandedDevopsQuestions.js';
import { expandedDatascienceQuestions } from './expandedDatascienceQuestions.js';

export const allQuestions = [
  ...frontendQuestions,
  ...expandedFrontendQuestions,
  ...backendQuestions,
  ...expandedBackendQuestions,
  ...fullstackQuestions,
  ...expandedFullstackQuestions,
  ...devopsQuestions,
  ...expandedDevopsQuestions,
  ...datascienceQuestions,
  ...expandedDatascienceQuestions,
  ...behavioralAndHrQuestions,
  ...codingQuestions
];

export default allQuestions;
