import { useAuth } from '../context/auth-context';
import { modeLabel, type Workspace } from '../lib/workspaces';
import { Badge } from '../components/ui';

export function ModeBadge({ workspace, className = '' }: { workspace: Workspace; className?: string }) {
  const { profile } = useAuth();
  const label = profile ? modeLabel(profile.role, workspace) : null;
  return label ? <Badge tone="neutral" className={className}>{label}</Badge> : null;
}
