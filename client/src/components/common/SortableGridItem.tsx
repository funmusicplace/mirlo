import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArtistButton } from "components/Artist/ArtistButtons";
import React from "react";
import { AiOutlineDrag } from "react-icons/ai";

const SortableGridItem: React.FC<{
  id: string | number;
  showHandle?: boolean;
  handleLabel?: string;
  hideHandleOnTouch?: boolean;
  dragWholeItem?: boolean;
  className?: string;
  children: React.ReactNode;
}> = ({
  id,
  showHandle,
  handleLabel,
  hideHandleOnTouch,
  dragWholeItem,
  className,
  children,
}) => {
  const {
    attributes,
    listeners,
    setActivatorNodeRef,
    setNodeRef,
    transform,
    transition,
  } = useSortable({ id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...(dragWholeItem && { ...listeners, "aria-label": handleLabel })}
      className={`relative [&_button]:opacity-0 hover:[&_button]:opacity-100 focus-within:[&_button]:opacity-100 pointer-coarse:[&_button]:opacity-100 ${className ?? ""}`}
    >
      {showHandle && (
        <ArtistButton
          type="button"
          className={`absolute top-2 right-2 z-[999] ${hideHandleOnTouch ? "pointer-coarse:hidden!" : ""}`}
          {...listeners}
          ref={setActivatorNodeRef}
          aria-label={handleLabel}
          startIcon={<AiOutlineDrag />}
        />
      )}
      {children}
    </div>
  );
};

export default SortableGridItem;
