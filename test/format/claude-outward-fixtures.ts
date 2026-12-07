// The outward tools slice 0's probe found in the pinned client's tool list
// (research/live/claude-reviewer-probe-2026-12-06.md; dogfood-23 owner ruling
// 9), written out here apart from src/format/claude-settings.ts, so a name
// dropped from the source list fails the settings tests.
export const outwardToolNames = [
  "Task",
  "CronCreate",
  "CronDelete",
  "CronList",
  "DesignSync",
  "EnterWorktree",
  "ExitWorktree",
  "ListAgents",
  "McpTaskCheck",
  "Monitor",
  "PushNotification",
  "RemoteTrigger",
  "ReportFindings",
  "ScheduleWakeup",
  "SendMessage",
  "Skill",
  "TaskStop",
  "Workflow",
]
