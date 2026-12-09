// Maximus inside a space: the same assistant, quota and rules as on the home page.
import { askMaximus } from "@/lib/maximus.functions";
import { parisToday } from "@/lib/maximus";
import { MaximusDock } from "./maximus";

export function MaximusOrb({ userId }: { userId: string }) {
  return (
    <MaximusDock
      variant="orb"
      userId={userId}
      day={parisToday()}
      ask={(input) => askMaximus({ data: input })}
    />
  );
}
