import AdminFilters from "components/Admin/AdminFilters";
import Button from "components/common/Button";
import Table from "components/common/Table";
import React from "react";
import { useTranslation } from "react-i18next";
import { FaCheck, FaDollarSign, FaEdit } from "react-icons/fa";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import api from "services/api";
import { getArtistUrl, getManageReleaseUrl, getReleaseUrl } from "utils/artist";
import usePagination from "utils/usePagination";

import CreatePurchaseModal from "./CreatePurchaseModal";

const pageSize = 100;

export const Index: React.FC = () => {
  const { t } = useTranslation("translation", { keyPrefix: "admin" });
  const navigate = useNavigate();
  const [results, setResults] = React.useState<TrackGroup[]>([]);
  const [purchaseTrackGroup, setPurchaseTrackGroup] =
    React.useState<TrackGroup | null>(null);
  const [total, setTotal] = React.useState<number>();
  const { page, PaginationComponent } = usePagination({ pageSize });
  const [searchParams] = useSearchParams();

  const callback = React.useCallback(async () => {
    const params =
      new URLSearchParams(searchParams.toString()) || new URLSearchParams();

    params.append("orderBy", "createdAt");
    params.append("skip", `${pageSize * page}`);
    params.append("take", `${pageSize}`);

    const { results, total: totalReuslts } = await api.getMany<TrackGroup>(
      `admin/trackGroups?${params?.toString()}`
    );
    setResults(results);
    setTotal(totalReuslts);
  }, [searchParams, page]);

  React.useEffect(() => {
    callback();
  }, [callback]);

  const onClickQueue = React.useCallback(
    (id: number) => {
      navigate(`/admin/content/track-groups/${id}`);
    },
    [navigate]
  );

  return (
    <>
      <h2>TrackGroups</h2>
      <AdminFilters fields={["title", "isPublished", "artistName"]} />
      <h3>Total results: {total}</h3>

      {results.length > 0 && (
        <Table>
          <thead>
            <tr>
              <th />
              <th>Title</th>
              <th>Artist</th>
              <th>Release date</th>
              <th>Created date</th>
              <th>Published</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {results.map((trackgroup, index) => (
              <tr key={trackgroup.id}>
                <td>{index + 1}</td>
                <td>
                  {trackgroup.artist ? (
                    <Link to={getReleaseUrl(trackgroup.artist, trackgroup)}>
                      {trackgroup.title}
                    </Link>
                  ) : (
                    trackgroup.title
                  )}{" "}
                  (id: {trackgroup.id})
                </td>
                <td>
                  {trackgroup.artist && (
                    <Link to={getArtistUrl(trackgroup.artist)}>
                      {trackgroup.artist.name}
                    </Link>
                  )}
                </td>
                <td>{trackgroup.releaseDate}</td>
                <td>{trackgroup.createdAt}</td>
                <td>{trackgroup.publishedAt ? <FaCheck /> : undefined}</td>
                <td className="alignRight">
                  <div className="flex gap-2 justify-end items-center">
                    {trackgroup.artist && (
                      <>
                        <Link to={getReleaseUrl(trackgroup.artist, trackgroup)}>
                          {t("publicPage")}
                        </Link>
                        <Link
                          to={getManageReleaseUrl(
                            trackgroup.artist,
                            trackgroup
                          )}
                        >
                          {t("managePage")}
                        </Link>
                      </>
                    )}
                    <Button
                      variant="transparent"
                      startIcon={<FaDollarSign />}
                      title="Add purchase for users"
                      onClick={() => setPurchaseTrackGroup(trackgroup)}
                    />
                    <Button
                      variant="transparent"
                      startIcon={<FaEdit />}
                      onClick={() => onClickQueue(trackgroup.id)}
                    />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <PaginationComponent amount={results.length} />
      <CreatePurchaseModal
        trackGroup={purchaseTrackGroup}
        onClose={() => setPurchaseTrackGroup(null)}
      />
    </>
  );
};

export default Index;
