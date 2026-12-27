import Link from "next/link";
import { getComponents } from "@/lib/requests/component";

export const dynamic = "force-dynamic";

export default async function ComponentsPage() {
  const components = await getComponents();

  return (
    <main>
      <h1>Composants</h1>
      <ul>
        {components.map((component: any) => (
          <li key={component.id}>
            <Link href={`/components/${component.slug}`}>{component.title}</Link>
            {component.componentBrands?.nodes?.length > 0 && (
              <span>
                {" "}— {component.componentBrands.nodes.map((brand: any) => brand.name).join(", ")}
              </span>
            )}
            {component.componentCategories?.nodes?.length > 0 && (
              <span>
                {" "}— {component.componentCategories.nodes.map((category: any) => category.name).join(", ")}
              </span>
            )}
          </li>
        ))}
      </ul>
    </main>
  );
}
