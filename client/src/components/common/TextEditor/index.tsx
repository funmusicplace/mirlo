import { css } from "@emotion/css";
import { CommandFunctionProps, DelayedPromiseCreator } from "@remirror/core";
import { prosemirrorNodeToHtml } from "@remirror/core-utils";
import {
  TableComponents,
  EditorComponent,
  Remirror,
  useRemirror,
} from "@remirror/react";
import React, { useEffect, useRef, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import {
  PlaceholderExtension,
  TableExtension,
  ImageExtension,
  wysiwygPreset,
  DropCursorExtension,
  IframeExtension,
  LinkExtension,
  ImageAttributes,
} from "remirror/extensions";
import "remirror/styles/all.css";

import FloatingLinkToolbar from "./FloatingLinkToolbar";
import { IframeEnterExtension } from "./IframeEnterExtension";
import MentionCommands from "./MentionCommands";
import { MentionHighlightExtension } from "./MentionHighlightExtension";
import SLASH_COMMANDS from "./slashCommandConfigs";
import SlashCommands from "./SlashCommands";
import { SlashCommandHighlightExtension } from "./SlashTrackHighlightExtension";
import TopToolbar from "./TopToolbar";
import { postImageAttrs, uploadPostImage } from "./uploadPostImage";
import { usePastedImageUpload } from "./usePastedImageUpload";

const extensions =
  (
    placeholder: string,
    mentionHighlightExt: MentionHighlightExtension | null,
    slashHighlightExt: SlashCommandHighlightExtension,
    postId?: number,
    reload?: () => void
  ) =>
  () => [
    new PlaceholderExtension({ placeholder }),
    new TableExtension({}),
    new DropCursorExtension({}),
    new ImageExtension({
      extraAttributes: {
        "data-image-id": { default: null },
      },
      uploadHandler: (
        files: { file: File; progress: (progress: number) => void }[]
      ): DelayedPromiseCreator<ImageAttributes>[] => {
        if (postId) {
          return files.map((f) => async (props: CommandFunctionProps) => {
            const image = await uploadPostImage(postId, f.file);
            reload?.();
            return postImageAttrs(image);
          });
        }
        return [];
      },
    }),
    new IframeExtension({ enableResizing: false }),
    new IframeEnterExtension({}),
    new LinkExtension({
      autoLink: true,
      selectTextOnClick: true,
      extraAttributes: {
        "data-mention-actor": { default: null },
        "data-mention-handle": { default: null },
      },
    }),
    ...(mentionHighlightExt ? [mentionHighlightExt] : []),
    slashHighlightExt,
    ...wysiwygPreset(),
  ];

const TextEditor: React.FC<{
  onChange: (val: any) => void;
  value: string;
  postId?: number;
  artistId?: number;
  reloadImages?: () => void;
  className?: string;
  disableFloatingToolbar?: boolean;
  basicStyles?: boolean;
  allowMentions?: boolean;
  label?: string;
  labelledBy?: string;
  describedBy?: string;
}> = ({
  onChange,
  value,
  postId,
  reloadImages,
  artistId,
  className,
  disableFloatingToolbar,
  basicStyles = false,
  allowMentions = true,
  label,
  labelledBy,
  describedBy,
}) => {
  const { t } = useTranslation("translation", { keyPrefix: "textEditor" });
  const mentionHighlightExtRef = useRef<MentionHighlightExtension | null>(null);
  if (!mentionHighlightExtRef.current) {
    mentionHighlightExtRef.current = new MentionHighlightExtension({});
  }
  const slashHighlightExtRef = useRef<SlashCommandHighlightExtension | null>(
    null
  );
  if (!slashHighlightExtRef.current) {
    slashHighlightExtRef.current = new SlashCommandHighlightExtension({
      triggers: SLASH_COMMANDS.map((c) => c.trigger),
    });
  }
  const { manager, state, setState } = useRemirror({
    extensions: extensions(
      t("typeSomething").toString(),
      allowMentions ? mentionHighlightExtRef.current : null,
      slashHighlightExtRef.current,
      postId,
      reloadImages
    ),
    content: value,
    stringHandler: "html",
    selection: "end",
  });

  const [headerHeight, setHeaderHeight] = useState(0);
  const uploadPastedImages = usePastedImageUpload({
    manager,
    postId,
    reloadImages,
    setState,
    onChange,
  });

  useEffect(() => {
    if (disableFloatingToolbar) {
      return;
    }

    const updateHeaderHeight = () => {
      // Look for visible sticky elements that are actually positioned at the top
      const allElements = document.querySelectorAll("*");
      let validHeader: HTMLElement | null = null;

      for (const element of allElements) {
        const className = element.getAttribute("class");
        if (!className || !className.includes("EditPostHeader")) continue;
        const styles = window.getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        if (rect.top === 0 && rect.height !== 0) {
          validHeader = element as HTMLElement;
          break;
        }
      }

      if (validHeader) {
        const rect = validHeader.getBoundingClientRect();
        setHeaderHeight(rect.bottom);
      } else {
        setHeaderHeight(75); // Fallback value
      }
    };

    // Update initially and on resize
    updateHeaderHeight();

    const resizeObserver = new ResizeObserver(updateHeaderHeight);
    const mutationObserver = new MutationObserver(updateHeaderHeight);

    // Observe document changes
    resizeObserver.observe(document.body);
    mutationObserver.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["style", "class"],
    });

    window.addEventListener("resize", updateHeaderHeight);
    window.addEventListener("scroll", updateHeaderHeight);

    return () => {
      resizeObserver.disconnect();
      mutationObserver.disconnect();
      window.removeEventListener("resize", updateHeaderHeight);
      window.removeEventListener("scroll", updateHeaderHeight);
    };
  }, [disableFloatingToolbar]);

  const baseClassName = css`
    p {
      margin-bottom: 1rem;
    }
    width: 100%;
    position: relative;

    /* Sticky toolbar styles */
    .sticky-toolbar-container {
      position: ${disableFloatingToolbar ? "static" : "sticky"};
      top: ${disableFloatingToolbar ? "auto" : `${headerHeight}px`};
      z-index: 1;
    }

    .remirror-editor {
      width: 100%;
      .ProseMirror {
        border: 1px solid var(--mi-darken-x-background-color);
        border-top: none;
      }

      .slash-command-highlight {
        background: var(--mi-darken-x-background-color);
        border-radius: 3px;
        font-weight: bold;
        padding: 3px 5px;
      }

      .mention-highlight {
        background: var(--mi-darken-x-background-color);
        border-radius: 3px;
        font-weight: bold;
        padding: 3px 5px;
        color: var(--mi-normal-foreground-color);
      }

      .mention-link {
        background: color-mix(in srgb, var(--mi-button-color) 15%, transparent);
        border-radius: 3px;
        font-weight: bold;
        padding: 3px 5px;
        color: var(--mi-button-color);
      }

      iframe {
        width: 100%;
      }

      iframe.remirror-iframe-youtube {
        min-height: 390px;
      }

      padding: 1rem;
      background-color: var(--mi-lighten-x-background-color);

      img {
        max-width: 100%;
      }

      ul,
      ol {
        list-style: disc;
        margin-left: 1rem;
        margin-bottom: 1.5rem;
      }

      li > ol,
      li > ul {
        list-style: lower-alpha;
      }
    }
  `;

  const combinedClassName = ["remirror-theme", baseClassName, className]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={combinedClassName}>
      <Remirror
        manager={manager}
        state={state}
        label={label}
        attributes={{
          ...(labelledBy ? { "aria-labelledby": labelledBy } : {}),
          ...(describedBy ? { "aria-describedby": describedBy } : {}),
        }}
        onChange={(parameter) => {
          if (parameter.tr?.docChanged) {
            onChange(prosemirrorNodeToHtml(parameter.state.doc));
          }
          setState(parameter.state);
          void uploadPastedImages();
        }}
      >
        <div className="sticky-toolbar-container">
          <TopToolbar
            postId={postId}
            artistId={artistId}
            basicStyles={basicStyles}
          />
        </div>
        <EditorComponent />
        <TableComponents />
        <FloatingLinkToolbar />
        <SlashCommands
          commands={SLASH_COMMANDS}
          anchorRef={slashHighlightExtRef.current!.anchorRef}
        />
        {allowMentions && (
          <MentionCommands
            anchorRef={mentionHighlightExtRef.current!.anchorRef}
          />
        )}
      </Remirror>
      {!basicStyles && (
        <div className="text-sm opacity-75 mt-1">
          <Trans
            t={t}
            i18nKey="slashCommandHint"
            components={{ code: <code /> }}
          />
        </div>
      )}
    </div>
  );
};

export default TextEditor;
