import { redirect } from "next/navigation";

/**
 * The front page is Hillary's hub. There is no public home page: the site runs on her Mac, so the only visitor is
 * her. /dashboard shows the Google sign-in when she is signed out. (In hosted mode the proxy answers / before this
 * page runs.)
 */
export default function Home() {
  redirect("/dashboard");
}
