import type { ReactNode } from "react";
import { Button } from "@/components/ui/Button";

interface TabOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
}

interface ManagementTabsProps<T extends string> {
  label: string;
  value: T;
  options: Array<TabOption<T>>;
  onChange: (value: T) => void;
}

export function ManagementTabs<T extends string>({ label, value, options, onChange }: ManagementTabsProps<T>) {
  return (
    <div className="filter-row" role="group" aria-label={label}>
      {options.map((option) => (
        <Button
          key={option.value}
          variant={value === option.value ? "primary" : "secondary"}
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
        >
          {option.icon}
          {option.label}
        </Button>
      ))}
    </div>
  );
}
