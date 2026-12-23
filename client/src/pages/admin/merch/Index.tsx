import AdminFilters from "components/Admin/AdminFilters";
import Money from "components/common/Money";
import Table from "components/common/Table";
import React from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router-dom";
import api from "services/api";
import {
  getArtistManageMerchUrl,
  getArtistUrl,
  getMerchUrl,
} from "utils/artist";
import usePagination from "utils/usePagination";

const pageSize = 100;

export const Index: React.FC = () => {
  const { t } = useTranslation("translation", { keyPrefix: "admin" });
  const [results, setResults] = React.useState<Merch[]>([]);
  const [total, setTotal] = React.useState<number>();
  const [searchParams] = useSearchParams();
  const { page, PaginationComponent } = usePagination({ pageSize });

  const callback = React.useCallback(async () => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("skip", `${pageSize * page}`);
    params.set("take", `${pageSize}`);
    const { results, total: totalResults } = await api.getMany<Merch>(
      `admin/merch?${params.toString()}`
    );
    setTotal(totalResults);
    setResults(results);
  }, [searchParams, page]);

  React.useEffect(() => {
    callback();
  }, [callback]);

  return (
    <>
      <h2>{t("merch")}</h2>
      <AdminFilters fields={["title", "artistName"]} />
      <h3>Total results: {total}</h3>
      {results.length > 0 && (
        <Table>
          <thead>
            <tr>
              <th />
              <th>{t("title")}</th>
              <th>Artist</th>
              <th>Price</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {results.map((merch, index) => (
              <tr key={merch.id}>
                <td>{index + 1}</td>
                <td>{merch.title}</td>
                <td>
                  {merch.artist && (
                    <Link to={getArtistUrl(merch.artist)}>
                      {merch.artist.name}
                    </Link>
                  )}
                </td>
                <td>
                  <Money
                    amount={merch.minPrice / 100}
                    currency={merch.currency}
                  />
                </td>
                <td className="whitespace-nowrap">
                  {merch.artist && (
                    <div className="flex gap-2 justify-end">
                      <Link to={getMerchUrl(merch.artist, merch)}>
                        {t("publicPage")}
                      </Link>
                      <Link
                        to={getArtistManageMerchUrl(merch.artist.id, merch.id)}
                      >
                        {t("managePage")}
                      </Link>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <PaginationComponent amount={results.length} total={total} />
    </>
  );
};

export default Index;
