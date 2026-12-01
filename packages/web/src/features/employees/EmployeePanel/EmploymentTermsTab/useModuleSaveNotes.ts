import { useWebModules } from "@/lib/modules";

/** What enabled modules say a change to a person's terms or week from a date does to them. */
export function useModuleSaveNotes(): (change: {
  firstName: string;
  startDate: string;
  today: string;
}) => string[] {
  const modules = useWebModules();
  return (change) =>
    modules.flatMap(({ employmentTerms }) => employmentTerms?.saveNote?.(change) ?? []);
}
