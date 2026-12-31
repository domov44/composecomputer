import { Suspense, type ComponentProps } from "react";
import CardDepths from "../block/CardDepths";
import DeepBuild from "../block/DeepBuild";
import HeroModel from "../block/HeroModel";
import TextTextSection from "../block/SectionTextText";

export type ContentBlock =
  | ({ __typename: "BlocksContentHeroModelLayout" } & ComponentProps<typeof HeroModel>)
  | ({ __typename: "BlocksContentSectionTextTextLayout" } & ComponentProps<typeof TextTextSection>)
  | ({ __typename: "BlocksContentCardDepthsLayout" } & ComponentProps<typeof CardDepths>)
  | ({ __typename: "BlocksContentDeepBuildLayout" } & ComponentProps<typeof DeepBuild>);

export default function ComponentAdapter({ data }: { data: ContentBlock }) {
  switch (data.__typename) {
    case "BlocksContentHeroModelLayout":
      return <HeroModel {...data} />;
    case "BlocksContentSectionTextTextLayout":
      return <TextTextSection left={data.left} right={data.right} />;
    /* these two read the parts: the rest of the page does not wait for them */
    case "BlocksContentCardDepthsLayout":
      return <Suspense fallback={null}><CardDepths {...data} /></Suspense>;
    case "BlocksContentDeepBuildLayout":
      return <Suspense fallback={null}><DeepBuild {...data} /></Suspense>;
    default:
      return null;
  }
}
