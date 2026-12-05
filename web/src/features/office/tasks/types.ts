export const TASK_BOARD_STATUSES = [
  "todo",
  "in_progress",
  "blocked",
  "review",
  "done",
] as const;

export type TaskBoardStatus = (typeof TASK_BOARD_STATUSES)[number];

export type TaskBoardCard = {
  id: string;
  title: string;
  status: TaskBoardStatus;
};