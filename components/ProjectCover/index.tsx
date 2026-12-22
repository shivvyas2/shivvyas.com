import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { forwardRef, type CSSProperties } from "react";
import type { Project } from "@/data/projectsData";
import styles from "./ProjectCover.module.scss";

type PreviewProps = {
  project: Project;
  sizes: string;
  priority?: boolean;
};

// The point every layer of a picture grows from. Sharing one keeps the parts
// lined up as they come forward. Matches transform-origin on the picture itself.
const ORIGIN = { x: 50, y: 88 };

// All three layouts use the same art and product imagery. Keep the art
// decorative so a screen reader hears just the project name and description.
export function ProjectPreview({ project, sizes, priority = false }: PreviewProps) {
  const { slug, img, preview, framedPreview, layers } = project;
  const screens = preview ?? [img];
  const portrait = screens.length > 1;
  return (
    <div className={styles.stage}>
      <div className={styles.backdrop}>
        <Image
          className={styles.art}
          data-depth={-900}
          src={`/images/covers/${slug}.webp`}
          alt=""
          width={1080}
          height={810}
          unoptimized
        />
      </div>
      <span className={styles.shadow} data-depth={40} aria-hidden="true" />
      <div className={`${styles.preview} ${portrait ? styles.phones : ""} ${framedPreview ? styles.framed : ""}`}>
        {screens.map((src, index) => (
          <Image
            key={src}
            data-depth={portrait ? (index === 1 ? 560 : 430) : 460}
            data-thickness={portrait ? 42 : 34}
            src={src}
            alt={priority && index === 0 ? `${project.title} preview — ${project.subtitle}` : ""}
            width={portrait ? 430 : 1500}
            height={portrait ? 932 : 1000}
            sizes={portrait ? "(max-width: 600px) 26vw, 230px" : sizes}
            priority={priority}
            quality={85}
          />
        ))}
        {layers && (
          // Hidden until 3D is on; lazy images don't download while hidden.
          <div className={styles.layers} aria-hidden="true">
            <Image data-depth={460} data-thickness={34} src={layers.behind} alt="" width={2000} height={1250} loading="lazy" unoptimized />
            {layers.pops.map(({ src, x, y, w, h, depth }) => (
              <span
                key={src}
                className={styles.pop}
                data-depth={depth}
                data-thickness={26}
                style={{
                  left: `${x}%`,
                  top: `${y}%`,
                  width: `${w}%`,
                  height: `${h}%`,
                  transformOrigin: `${((ORIGIN.x - x) / w) * 100}% ${((ORIGIN.y - y) / h) * 100}%`,
                } as CSSProperties}
              >
                <Image src={src} alt="" fill sizes="200px" loading="lazy" unoptimized />
              </span>
            ))}
          </div>
        )}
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
          <div data-depth={110}>
            <h3>{project.title}</h3>
            <p>{project.subtitle}</p>
          </div>
          <ArrowUpRight data-depth={170} aria-hidden="true" strokeWidth={1.5} />
        </div>
      </Link>
    );
  },
);
