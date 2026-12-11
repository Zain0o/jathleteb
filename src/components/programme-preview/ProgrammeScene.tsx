import { CheckCircleIcon } from "@phosphor-icons/react/dist/csr/CheckCircle";
import { PlayCircleIcon } from "@phosphor-icons/react/dist/csr/PlayCircle";
import type { Level } from "../../data";
import { sampleCourses, sampleLessons } from "../../platform/sample";
import { Stage } from "./kit/stage";
import { Bar, Window } from "./kit/window";
import { Row } from "./kit/parts/row";
import "./scene.css";

// Adapted from Stageshow's static-card: one cropped product surface and one
// progress detail over the sidebar. Compact replaces the desktop anatomy.
export default function ProgrammeScene({ level }: { level: Level }) {
  const course = sampleCourses.find((c) => c.id === level)!;
  const lessons = sampleLessons(level);
  const lessonList = (
    <div className="ps-lessons">
      {lessons.slice(0, 3).map((lesson, i) => (
        <Row
          key={lesson.id}
          pad={10}
          selected={i === 1}
          className="ps-lesson"
          lead={
            i === 0 ? (
              <CheckCircleIcon size={18} weight="fill" />
            ) : (
              <PlayCircleIcon size={18} weight="fill" />
            )
          }
          title={lesson.title}
        />
      ))}
      <Row
        className="ps-filler"
        title={<Bar w={130} h={6} tone={2} />}
        pad={10}
      />
    </div>
  );
  const progress = (
    <div className="ps-progress">
      <div className="ps-progress-label">Lessons complete</div>
      <div className="ps-progress-count">
        1 <span>/ 4</span>
      </div>
      <div className="ps-progress-track">
        <span />
      </div>
      <div className="ps-progress-foot">One lesson at a time.</div>
    </div>
  );
  return (
    <div
      role="img"
      aria-label={`Illustration of the ${course.title} sample programme, with a lesson list and one of four lessons completed. This is example progress.`}
    >
      <Stage
        width={800}
        height={352}
        compact={{ below: 680, width: 320, height: 360 }}
        theme="dark"
        accent="#c2ed60"
        fidelity="realistic"
        className="programme-scene"
      >
        {(_s, _rect, layout) =>
          layout === "compact" ? (
            <div className="ps-mobile">
              <div className="ps-mobile-top">Your programme</div>
              <div className="ps-course-title">{course.title}</div>
              {progress}
              {lessonList}
            </div>
          ) : (
            <>
              <Window url="Your learning workspace" className="ps-window">
                <aside className="ps-sidebar">
                  <div className="ps-sidebar-label">Learning</div>
                  {[72, 54, 80, 62, 42, 67].map((width, i) => (
                    <Bar key={i} w={width} h={6} tone={2} />
                  ))}
                </aside>
                <div className="ps-main">
                  <div className="ps-course-title">{course.title}</div>
                  {lessonList}
                </div>
              </Window>
              <div className="ps-detail">{progress}</div>
            </>
          )
        }
      </Stage>
    </div>
  );
}
