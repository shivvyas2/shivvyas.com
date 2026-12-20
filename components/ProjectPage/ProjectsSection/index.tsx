import { ProjectCover } from "@/components/ProjectCover";
import styles from "./ProjectsSection.module.scss";
import { projects } from "@/data/projectsData";
import { useEffect, useRef } from "react";
import { gsap } from "@/libs/gsap";

export default function ProjectsSection() {
  const cardRefs = useRef<HTMLAnchorElement[]>([]);

  const addToRefs = (el: HTMLAnchorElement | null) => {
    if (el && !cardRefs.current.includes(el)) {
      cardRefs.current.push(el);
    }
  };

  useEffect(() => {
    const media = gsap.matchMedia();
    media.add(
      "(min-width: 841px) and (prefers-reduced-motion: no-preference)",
      () => {
        gsap.from(cardRefs.current, {
          opacity: 0,
          y: "10%", // Move cards from below
          duration: 1.2,
          stagger: 0.1, // Stagger animation for each card
          ease: "power3.out",
          delay: 0,
        });
      },
    );
    return () => media.revert();
  }, []);

  return (
    <section className={styles.ProjectsSection}>
      <div className={styles.wrapper}>
        {projects.map((project) => (
          <ProjectCover
            key={project.slug}
            project={project}
            sizes="(max-width: 600px) 80vw, 38vw"
            className={styles.projectCard}
            ref={addToRefs}
          />
        ))}
      </div>
    </section>
  );
}
