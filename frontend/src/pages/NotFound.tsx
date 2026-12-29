import { Compass } from "lucide-react";
import { Link } from "react-router-dom";
import { EmptyState } from "../components/ui";
export default function NotFound() { return <EmptyState icon={<Compass size={22} />} title="Page not found" body="That page doesn't exist or you may not have access to it." action={<Link to="/" className="btn-primary">Back to overview</Link>} />; }
