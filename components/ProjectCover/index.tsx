import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { forwardRef } from "react";
import type { Project } from "@/data/projectsData";
import styles from "./ProjectCover.module.scss";

type PreviewProps = {
  project: Project;
  sizes: string;
  priority?: boolean;
};

// All three layouts use the same art and product imagery. Keep the art
// decorative so a screen reader hears just the project name and description.
export function ProjectPreview({ project, sizes, priority = false }: PreviewProps) {
  const { slug, img, preview, framedPreview } = project;
  const screens = preview ?? [img];
  const portrait = screens.length > 1;
  return (
    <div className={styles.stage}>
      <Image
        className={styles.art}
        src={`/images/covers/${slug}.webp`}
        alt=""
        width={1080}
        height={810}
        unoptimized
      />
      <div className={`${styles.preview} ${portrait ? styles.phones : ""} ${framedPreview ? styles.framed : ""}`}>
        {screens.map((src, index) => (
          <Image
            key={src}
            src={src}
            alt={priority && index === 0 ? `${project.title} preview — ${project.subtitle}` : ""}
            width={portrait ? 430 : 1500}
            height={portrait ? 932 : 1000}
            sizes={portrait ? "(max-width: 600px) 26vw, 230px" : sizes}
            priority={priority}
            quality={85}
          />
        ))}
      </div>
    </div>
  );
}

type CoverProps = Pick<PreviewProps, "project" | "sizes"> & { className: string };

export const ProjectCover = forwardRef<HTMLAnchorElement, CoverProps>(
  function ProjectCover({ project, className, sizes }, ref) {
    return (
      <Link
        ref={ref}
        href={`/projects/${project.slug}`}
        className={`${styles.cover} ${className}`}
      >
        <ProjectPreview project={project} sizes={sizes} />
        <div className={styles.caption}>
          <div>
            <h3>{project.title}</h3>
            <p>{project.subtitle}</p>
          </div>
          <ArrowUpRight aria-hidden="true" strokeWidth={1.5} />
        </div>
      </Link>
    );
  },
);
