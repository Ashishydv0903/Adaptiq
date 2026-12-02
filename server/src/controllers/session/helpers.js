import mongoose from 'mongoose';
import { Question, Skill } from '../../models/index.js';
import { allQuestions } from '../../seed/questions/allQuestions.js';
import { comprehensiveSkills } from '../../seed/skillsData.js';
import { mapQuestionsWithSkillIds } from '../../seed/index.js';
import { getSanitizedHintLadder } from '../../services/scoring/hintLadder.js';
import poolCache from '../../services/cache/poolCache.js';

/**
 * Strips confidential evaluation benchmarks (ideal answers, isCorrect flags, hidden test cases) before sending to client
 */
export const sanitizeQuestionForCandidate = (question, unlockedHints = []) => {
  if (!question) return null;
  const qObj = question.toObject ? question.toObject() : { ...question };
  delete qObj.idealAnswer;
  if (qObj.options && Array.isArray(qObj.options)) {
    qObj.options = qObj.options.map(({ text }) => ({ text }));
  }
  // Expose only visible test cases to candidate
  if (qObj.testCases && Array.isArray(qObj.testCases)) {
    qObj.testCases = qObj.testCases
      .filter((tc) => !tc.isHidden)
      .map(({ input, expectedOutput, explanation }) => ({ input, expectedOutput, explanation }));
  }
  // Sanitize hint ladder (hide text for locked levels)
  qObj.hints = getSanitizedHintLadder(qObj, unlockedHints);
  return qObj;
};

/**
 * Ensures question bank is populated; auto-seeds from allQuestions if collection is empty.
 * Caches question pool per track with 5-minute TTL and single-flight DB fetch.
 */
export const getOrSeedQuestionPool = async (track) => {
  return poolCache.getQuestionPool(track, async () => {
    let questionPool = [];

    try {
      const q = Question.find({ track, status: 'active' });
      questionPool = typeof q?.lean === 'function' ? await q.lean() : await q;
    } catch (err) {
      questionPool = [];
    }

    // If questions were found (e.g. from DB or test mock), return them immediately
    if (questionPool && questionPool.length > 0) {
      return questionPool;
    }

    // If DB is connected and empty, auto-seed
    if (mongoose.connection.readyState === 1) {
      try {
        const skillCount = await Skill.countDocuments().catch(() => 0);
        if (skillCount === 0) {
          const skillsToInsert = comprehensiveSkills.map(({ prerequisites, ...rest }) => ({
            ...rest,
            prerequisites: []
          }));
          await Skill.insertMany(skillsToInsert).catch(() => {});
        }

        const skills = await Skill.find().catch(() => []);
        const skillMap = new Map();
        for (const s of skills) {
          skillMap.set(s.slug, s._id);
        }

        const toInsert = mapQuestionsWithSkillIds(allQuestions, skillMap).map((q) => ({
          ...q,
          status: 'active'
        }));

        await Question.insertMany(toInsert);
        const q = Question.find({ track, status: 'active' });
        questionPool = typeof q?.lean === 'function' ? await q.lean() : await q;
        if (questionPool && questionPool.length > 0) {
          return questionPool;
        }
      } catch (err) {
        // Ignore and fallback
      }
    }

    // Fallback to in-memory question bank
    return allQuestions
      .filter((q) => q.track === track)
      .map((q, idx) => ({
        ...q,
        _id: `mem_q_${track}_${idx}`,
        id: `mem_q_${track}_${idx}`
      }));
  });
};
