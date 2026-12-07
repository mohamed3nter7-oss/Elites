import {
  BookOpenText,
  CalendarClock,
  FileStack,
  History,
  MessageCircleQuestion,
  NotebookPen,
  Scale,
  ScrollText,
  type LucideIcon,
} from "lucide-react";

export type TabKey = "files" | "summary" | "timeline" | "legal" | "analysis" | "ask" | "notes" | "history";

// Order follows the lawyer's journey (User Flow §4).
export const TABS: { key: TabKey; icon: LucideIcon }[] = [
  { key: "files", icon: FileStack },
  { key: "summary", icon: ScrollText },
  { key: "timeline", icon: CalendarClock },
  { key: "legal", icon: Scale },
  { key: "analysis", icon: BookOpenText },
  { key: "ask", icon: MessageCircleQuestion },
  { key: "notes", icon: NotebookPen },
  { key: "history", icon: History },
];
