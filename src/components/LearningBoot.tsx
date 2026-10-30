import { BrandMark } from "./BrandMark";
import "../learning-boot.css";
export function LearningBoot() {
  return (
    <div
      className="learning-boot"
      role="status"
      aria-label="Opening your learning workspace"
    >
      <div className="learning-boot-brand" role="img" aria-label="Jathleteb">
        <BrandMark />
      </div>
      <div className="learning-boot-content">
        <p>OPENING YOUR WORKSPACE.</p>
        <span>Getting your training space ready.</span>
        <div className="learning-boot-shape" aria-hidden="true" />
      </div>
    </div>
  );
}
