import { BrandLoader } from "./BrandLoader";
import "../learning-boot.css";
export function LearningBoot() {
  return (
    <div className="learning-boot">
      <div className="learning-boot-content">
        <BrandLoader label="Opening your learning workspace" />
        <p>OPENING YOUR WORKSPACE.</p>
        <span>Getting your training space ready.</span>
        <div className="learning-boot-shape" aria-hidden="true" />
      </div>
    </div>
  );
}
