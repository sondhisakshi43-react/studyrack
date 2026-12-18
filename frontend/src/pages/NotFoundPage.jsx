import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { EmptyState } from '../components/ui/Feedback';
import { Button } from '../components/ui/Button';

export default function NotFoundPage() {
  return (
    <EmptyState
      icon={Compass}
      title="Page not found"
      description="The page you're looking for doesn't exist or you don't have access to it."
      action={<Link to="/dashboard"><Button>Back to dashboard</Button></Link>}
    />
  );
}
