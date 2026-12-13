export type Frame = { angle: number; depth: number };

export type Lesson = {
  step: number;
  frame: Frame;
  frames: Frame[];
  replay: boolean;
  done: [boolean, boolean, boolean, boolean];
};

export const startLesson = (replay: boolean): Lesson => ({
  step: 0,
  frame: { angle: 48, depth: 38 },
  frames: [],
  replay,
  done: [false, false, false, false],
});

function latchStep(step: number, frame: Frame, done: [boolean, boolean, boolean, boolean]): [boolean, boolean, boolean, boolean] {
  const next: [boolean, boolean, boolean, boolean] = [...done];
  if (step === 0 && frame.angle >= 85) next[0] = true;
  if (step === 1 && frame.depth >= 65) next[1] = true;
  if (step === 2 && frame.angle <= 5) next[2] = true;
  return next;
}

export function updateLessonFrame(lesson: Lesson, patch: Partial<Frame>): Lesson {
  const frame = { ...lesson.frame, ...patch };
  return {
    ...lesson,
    frame,
    done: latchStep(lesson.step, frame, lesson.done),
  };
}

export function isLessonReady(lesson: Lesson, selectedClearance: number | undefined, minClearance: number): boolean {
  if (lesson.step === 0) return lesson.done[0] || lesson.frame.angle >= 85;
  if (lesson.step === 1) return lesson.done[1] || lesson.frame.depth >= 65;
  if (lesson.step === 2) return lesson.done[2] || lesson.frame.angle <= 5;
  if (lesson.step === 3) return selectedClearance !== undefined && selectedClearance >= minClearance;
  return true;
}

export function advanceLesson(lesson: Lesson): Lesson {
  const done = latchStep(lesson.step, lesson.frame, lesson.done);
  if (lesson.step < 4) done[lesson.step] = true;
  return {
    ...lesson,
    step: lesson.step + 1,
    frame: { ...lesson.frame, angle: lesson.step === 3 ? 90 : lesson.frame.angle },
    frames: [...lesson.frames.slice(0, lesson.step), lesson.frame],
    done,
  };
}

export function rewindLesson(lesson: Lesson): Lesson {
  if (lesson.step <= 0) return lesson;
  return {
    ...lesson,
    step: lesson.step - 1,
    frame: lesson.frames[lesson.step - 1] ?? lesson.frame,
  };
}
