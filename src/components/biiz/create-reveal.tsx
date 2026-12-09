import { useState, type ReactNode } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Content-first: the list leads, creation waits behind one button (open by default when the list is empty). */
export function CreateReveal({
  label,
  startOpen = false,
  children,
}: {
  label: string;
  startOpen?: boolean;
  children: (close: () => void) => ReactNode;
}) {
  const [choice, setOpen] = useState<boolean | null>(null);
  const open = choice ?? startOpen;
  if (!open)
    return (
      <div className="flex justify-end">
        <Button onClick={() => setOpen(true)}>
          <Plus />
          {label}
        </Button>
      </div>
    );
  return (
    <div className="relative">
      <Button
        size="icon"
        variant="ghost"
        aria-label="Fermer"
        className="absolute right-2 top-2 z-10"
        onClick={() => setOpen(false)}
      >
        <X />
      </Button>
      {children(() => setOpen(false))}
    </div>
  );
}
