using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using MiniWebsite.Infrastructure.Persistence;

#nullable disable

namespace MiniWebsite.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    [DbContext(typeof(ApplicationDbContext))]
    [Migration("20261221131000_AddReferralOfferPlanCategory")]
    public class AddReferralOfferPlanCategory : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "PlanCategory",
                table: "referral_offers",
                type: "varchar(40)",
                maxLength: 40,
                nullable: false,
                defaultValue: "DB Profile");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(name: "PlanCategory", table: "referral_offers");
        }
    }
}
