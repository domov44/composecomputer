import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import ModelViewer from "@/components/ModelViewer";
import { getComponentBySlug } from "@/lib/requests/component";

type Props = PageProps<"/components/[slug]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const component = await getComponentBySlug(slug);

  return {
    title: component ? `${component.title} | Composants` : "Composant introuvable",
    description: component
      ? `${component.title} : marque, catégorie et modèles 3D disponibles.`
      : undefined,
  };
}

function formatDate(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.valueOf())
    ? value
    : new Intl.DateTimeFormat("fr-FR", { dateStyle: "long" }).format(date);
}

function formatPrice(value?: number | null, currency?: string[] | null) {
  if (value == null) return "—";
  // Sold with another part.
  if (value === 0) return "Inclus";
  const code = currency?.[0];
  if (code && /^[A-Z]{3}$/.test(code)) {
    try {
      return new Intl.NumberFormat("fr-FR", {
        style: "currency",
        currency: code,
        maximumFractionDigits: 2,
      }).format(value);
    } catch {
      // Fall back to the raw amount if WordPress contains an unsupported currency code.
    }
  }
  return String(value);
}

export default async function ComponentPage({ params }: Props) {
  const { slug } = await params;
  const component = await getComponentBySlug(slug);

  if (!component) notFound();

  const brands = component.componentBrands?.nodes ?? [];
  const categories = component.componentCategories?.nodes ?? [];
  const models = component.models ?? [];
  const general = component.componentGeneral;

  return (
    <main className="component-page">
      <Link className="component-back" href="/components">
        ← Tous les composants
      </Link>

      <header className="component-heading">
        <p className="component-eyebrow">Fiche composant</p>
        <h1>{component.title}</h1>
        <div className="component-tags" aria-label="Marques et catégories">
          {brands.map((brand: any) => (
            <span className="component-tag" key={brand.slug}>{brand.name}</span>
          ))}
          {categories.map((category: any) => (
            <span className="component-tag component-tag-muted" key={category.slug}>
              {category.name}
            </span>
          ))}
        </div>
      </header>

      <section className="component-model-section" aria-labelledby="model-heading">
        <div className="component-section-heading">
          <div>
            <p className="component-eyebrow">Aperçu interactif</p>
            <h2 id="model-heading">Modèle 3D</h2>
          </div>
          {models.length > 0 && (
            <span className="component-model-count">
              {models.length} {models.length === 1 ? "modèle" : "modèles"}
            </span>
          )}
        </div>

        {models.length > 0 ? (
          <div className="component-model-grid">
            {models.map((model: any) => (
              <article className="component-model-card" key={model.id}>
                <ModelViewer model={model} />
                <div className="component-model-caption">
                  <h3>{model.title}</h3>
                  <a href={model.sourceUrl} target="_blank" rel="noreferrer">
                    Télécharger le fichier GLB ↗
                  </a>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <p className="component-empty-model">Aucun modèle 3D n’est associé à ce composant.</p>
        )}
      </section>

      <section className="component-info-section" aria-labelledby="product-heading">
        <div className="component-section-heading">
          <div>
            <p className="component-eyebrow">Champs ACF · Component General</p>
            <h2 id="product-heading">Données produit</h2>
          </div>
        </div>
        <dl className="component-info-grid">
          <div><dt>Nom commercial</dt><dd>{general?.commercialName || "—"}</dd></div>
          <div><dt>Numéro de modèle</dt><dd>{general?.modelNumber || "—"}</dd></div>
          <div><dt>Famille produit</dt><dd>{general?.productFamily || "—"}</dd></div>
          <div><dt>Génération</dt><dd>{general?.generation || "—"}</dd></div>
          <div><dt>Date de sortie</dt><dd>{formatDate(general?.releaseDate)}</dd></div>
          <div><dt>Prix public conseillé</dt><dd>{formatPrice(general?.msrp, general?.currency)}</dd></div>
          <div><dt>Prix actuel</dt><dd>{formatPrice(general?.currentPrice, general?.currency)}</dd></div>
          <div><dt>Disponibilité</dt><dd>{general?.marketStatus?.join(", ") || "—"}</dd></div>
          <div><dt>SKU fabricant</dt><dd>{general?.manufacturerSku || "—"}</dd></div>
          <div><dt>EAN</dt><dd>{general?.ean || "—"}</dd></div>
          {general?.manufacturerUrl && (
            <div className="component-info-wide">
              <dt>Page fabricant</dt>
              <dd><a href={general.manufacturerUrl} target="_blank" rel="noreferrer">Ouvrir le site fabricant ↗</a></dd>
            </div>
          )}
          {general?.shortDescription && (
            <div className="component-info-wide">
              <dt>Description</dt>
              <dd>{general.shortDescription}</dd>
            </div>
          )}
        </dl>
      </section>

      <section className="component-info-section" aria-labelledby="info-heading">
        <div className="component-section-heading">
          <div>
            <p className="component-eyebrow">WordPress</p>
            <h2 id="info-heading">Informations</h2>
          </div>
        </div>
        <dl className="component-info-grid">
          <div><dt>Marque</dt><dd>{brands.map((brand: any) => brand.name).join(", ") || "—"}</dd></div>
          <div><dt>Catégorie</dt><dd>{categories.map((category: any) => category.name).join(", ") || "—"}</dd></div>
          <div><dt>Slug</dt><dd>{component.slug}</dd></div>
          <div><dt>Identifiant WordPress</dt><dd>{component.databaseId}</dd></div>
          <div><dt>Publié le</dt><dd>{formatDate(component.date)}</dd></div>
          <div><dt>Modifié le</dt><dd>{formatDate(component.modified)}</dd></div>
          <div className="component-info-wide">
            <dt>URL WordPress</dt>
            <dd><a href={component.uri} target="_blank" rel="noreferrer">{component.uri} ↗</a></dd>
          </div>
        </dl>
      </section>
    </main>
  );
}
