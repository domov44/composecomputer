import type { ComponentProps } from "react";
import HeroModel from "../block/HeroModel";
import TextTextSection from "../block/SectionTextText";

export type ContentBlock =
  | ({ __typename: "BlocksContentHeroModelLayout" } & ComponentProps<typeof HeroModel>)
  | ({ __typename: "BlocksContentSectionTextTextLayout" } & ComponentProps<typeof TextTextSection>);

export default function ComponentAdapter({ data }: { data: ContentBlock }) {
  switch (data.__typename) {
    case "BlocksContentHeroModelLayout":
      return <HeroModel {...data} />;
    case "BlocksContentSectionTextTextLayout":
      return <TextTextSection left={data.left} right={data.right} />;
    default:
      return null;
  }
}
