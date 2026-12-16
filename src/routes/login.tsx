import { createFileRoute, Navigate } from "@tanstack/react-router";
import { Shell, StaffSignIn, useStaff } from "@/components/subsafe-shell";
import { WorkspaceSkeleton } from "@/components/workspace-skeleton";
import { pageHead } from "@/lib/subsafe";

export const Route = createFileRoute("/login")({
  head: () => pageHead("Sign in", "Sign in to your restaurant's SubSafe workspace."),
  component: Login,
});

function Login() {
  const staff = useStaff();
  return <Shell>
    {!staff.ready ? <WorkspaceSkeleton label="Checking sign-in" /> : staff.email ? <Navigate to="/app" /> : <StaffSignIn title="Sign in to SubSafe" note="Use the email your restaurant invited, or the one you signed up with." />}
  </Shell>;
}
