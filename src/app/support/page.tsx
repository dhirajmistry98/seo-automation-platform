import { permanentRedirect } from "next/navigation";

export default function SupportPage(): never {
  permanentRedirect("/doc#support");
}
