import type { PropsWithChildren, ReactNode } from "react";
import { Card, CardHeader } from "@/components/ui/Card";

interface GraphCardProps extends PropsWithChildren {
  title: string;
  description: string;
  action?: ReactNode;
}

export function GraphCard({ title, description, action, children }: GraphCardProps) {
  return (
    <Card>
      <CardHeader description={description} action={action}>{title}</CardHeader>
      {children}
    </Card>
  );
}
